// components/DealBuilder.js
//
// Coupon/deal wizard popup. Two shapes, driven by utils/dealCatalog.js:
//   - "bundle" deals (fixed named slots, e.g. 2 pizzas + wings): every spot
//     shows from the start, empty ones dashed, filled ones as item cards.
//   - "list" deals (one or more eligible item types, a running quantity):
//     numbered item cards with Edit / Remove (Undo for a few seconds), empty
//     spots up to the minimum, and the "Choose an item" list underneath
//     (skipped when there's only one kind, e.g. a single-pizza deal).
// The look comes from components/DealCards.js (shared with ComboBuilder).
//
// Per-item customization reuses the existing PizzaBuilder/WingsBuilder/
// SideBuilder popups with addToCartDirect={false}, the same nested-overlay
// pattern ComboBuilder already uses.
//
// "Add Deal to Cart" adds each item to the cart as its OWN line, tagged
// with the coupon (see applyDealItems in CartSystem.js); the coupon price is
// worked out on the cart by priceCart() in Pricing.js (the button's price is
// a preview from the same function). Opened with a coupon that's already in
// the cart (openDealRef), it adds more items to that one.
import React, { useState, useMemo, useEffect, useRef } from "react";
import PizzaBuilder from "./PizzaBuilder";
import WingsBuilder from "./WingsBuilder";
import SideBuilder from "./SideBuilder";
import { formatMoney, describePizzaFull, sharedToppings, priceCart, pizzaSizeText } from "./Pricing";
import { useCart } from "./CartSystem";
import DebugPizzaOverlay from "./modals/DebugPizzaOverlay";
import { findDealById, dealSlotConfig, dealUnitToCartItem } from "../utils/dealCatalog";
import {
  DealHeader,
  DealStatus,
  DealSectionTitle,
  DealItemCard,
  DealEmptyCard,
  DealUndoToast,
  DealCta,
  dealCardText,
} from "./DealCards";

// A bundle deal's pizzas share their toppings (two 1-topping pizzas = 2 to
// split any way). For the pizza builder's note: the combined total, and how
// many the other pizzas already use. buildFor(slot) returns that slot's pizza.
function bundleToppingPool(deal, slotKey, buildFor) {
  if (deal?.mode !== "bundle") return null;
  const pizzaSlots = (deal.items || []).filter((k) => deal.build?.[k]?.itemType === "pizza-byo");
  if (pizzaSlots.length < 2 || !pizzaSlots.includes(slotKey)) return null;
  const total = pizzaSlots.reduce((n, k) => n + (Number(deal.build[k].includedToppings) || 0), 0);
  const others = pizzaSlots.filter((k) => k !== slotKey).map((k) => ({ build: buildFor(k), included: 0 }));
  return { total, usedElsewhere: sharedToppings(others).used, pizzas: pizzaSlots.length };
}

const RED = "#E91E28"; // kept only for the destructive "Discard coupon" button
const BORDER = "var(--menu-box-border)";
const BG = "var(--menu-box-bg)";
const BROWN = "var(--text-brown)";

const removeCouponLink = {
  display: "block",
  width: "100%",
  textAlign: "center",
  background: "none",
  border: "none",
  color: BROWN,
  fontWeight: 800,
  textTransform: "uppercase",
  textDecoration: "underline",
  marginTop: 10,
  cursor: "pointer",
  fontSize: "var(--fs-min)",
};

// Picture for a deal item: the same photos the menu and cart use.
const SIDE_IMAGES = {
  "French Fries": "/images/sides/fries.jpg",
  Poutine: "/images/sides/poutine.jpg",
  "Shawarma Poutine": "/images/sides/shawarma-poutine.jpg",
  "Onion Rings": "/images/sides/onion-rings.jpg",
  "Cheesy Garlic Bread": "/images/sides/cheesy-garlic-bread.jpg",
  "Garlic Bread": "/images/sides/garlic-bread.jpg",
};
function itemImage(item = {}) {
  switch (item.itemType) {
    case "pizza-byo":
      return "/images/pizzas/overhead/pepperoni.webp";
    case "wings":
      return "/images/wings.jpg";
    case "garlic-bread-choice":
      return SIDE_IMAGES["Cheesy Garlic Bread"];
    case "side":
      return SIDE_IMAGES[item.sideName] || "/images/sides/sides-cover.jpg";
    default:
      return "/images/menu_combos.png";
  }
}

function ItemThumb({ src, size = 44 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        flex: "0 0 auto",
        borderRadius: 4,
        overflow: "hidden",
        border: `1px solid ${BORDER}`,
        background: "#fff",
      }}
    >
      <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </div>
  );
}

export default function DealBuilder({ onClose: onCloseProp }) {
  const { applyDealItems, openDealId, openDealRef, closeDealBuilder, items: cartItems, pricing, service } = useCart();
  const onClose = onCloseProp || closeDealBuilder;
  const deal = openDealId ? findDealById(openDealId) : null;
  const isBundle = deal?.mode === "bundle";

  // Adding more items to a coupon already in the cart: what it already has.
  const existingLines = useMemo(
    () => (openDealRef ? cartItems.filter((it) => it?.deal?.ref === openDealRef) : []),
    [openDealRef, cartItems]
  );
  const existingStatus = openDealRef ? (pricing?.deals || []).find((d) => d.id === openDealRef) : null;
  const existingUnits = existingStatus?.units || 0;
  const existingSlots = useMemo(() => new Set(existingLines.map((it) => it.deal?.slot)), [existingLines]);

  const [bundleItems, setBundleItems] = useState({});
  const [builds, setBuilds] = useState([]);
  const [openCategoryKey, setOpenCategoryKey] = useState(null);
  const [customizing, setCustomizing] = useState(null); // { key, itemType, slotKey, unitIndex }
  const [isDirty, setIsDirty] = useState(false);
  const [pendingClose, setPendingClose] = useState(null);
  const [flashKey, setFlashKey] = useState(null); // the card that just got added/edited
  const [undo, setUndo] = useState(null); // { index, unit, text } after a Remove
  const flashTimer = useRef(null);
  const undoTimer = useRef(null);
  const choicesRef = useRef(null);

  useEffect(() => () => {
    clearTimeout(flashTimer.current);
    clearTimeout(undoTimer.current);
  }, []);

  const flash = (key) => {
    clearTimeout(flashTimer.current);
    setFlashKey(key);
    flashTimer.current = setTimeout(() => setFlashKey(null), 2200);
  };

  useEffect(() => {
    if (!deal) return;
    setBundleItems({});
    setBuilds([]);
    setOpenCategoryKey(null);
    setCustomizing(null);
    setIsDirty(false);
  }, [deal?.id, openDealRef]);

  const resetAll = () => {
    setFlashKey(null);
    setUndo(null);
    setBundleItems({});
    setBuilds([]);
    setOpenCategoryKey(null);
    setCustomizing(null);
    setIsDirty(false);
  };

  const askToDiscard = (fn) => setPendingClose(() => fn);

  const handleCloseWizard = () => {
    if (isDirty) {
      askToDiscard(() => {
        resetAll();
        onClose();
      });
      return;
    }
    resetAll();
    onClose();
  };

  // ---- Bundle mode ----
  // A slot is done once it's built here, or (adding to a coupon already in
  // the cart) when the cart already has that item.
  const bundleSlotComplete = (key) => !!bundleItems[key] || existingSlots.has(key);
  const bundleIsComplete = isBundle && (deal.items || []).every(bundleSlotComplete);
  const currentBundleKey = isBundle ? (deal.items || []).find((k) => !bundleSlotComplete(k)) : null;

  const startSlot = (key) => {
    const config = deal.build[key];
    setCustomizing({ key, itemType: config.itemType, slotKey: key, unitIndex: null });
  };

  const commitSlot = (key, payload) => {
    setBundleItems((prev) => ({ ...prev, [key]: payload }));
    setCustomizing(null);
    setIsDirty(true);
    flash(key);
  };

  // ---- List mode ----
  const eligibleItems = deal?.eligibleItems || [];
  const singleEligible = eligibleItems.length === 1 ? eligibleItems[0] : null;
  const minQty = deal?.minQty || 1;
  const maxQty = deal?.maxQty || null;
  const unitCount = existingUnits + builds.length; // items in this coupon so far
  const listIsComplete = !isBundle && builds.length > 0 && unitCount >= minQty;
  const listAtMax = !isBundle && maxQty != null && unitCount >= maxQty;

  const startNewUnit = (eligibleItem) => {
    setCustomizing({ key: eligibleItem.key, itemType: eligibleItem.itemType, slotKey: null, unitIndex: null });
  };

  const startEditUnit = (index) => {
    const unit = builds[index];
    if (!unit) return;
    setCustomizing({ key: unit.itemKey, itemType: unit.itemType, slotKey: null, unitIndex: index });
  };

  const removeUnit = (index) => {
    setBuilds((prev) => prev.filter((_, i) => i !== index));
    setIsDirty(true);
  };

  const commitUnit = (eligibleItemKey, itemType, payload) => {
    const unit = { ...payload, itemKey: eligibleItemKey, itemType };
    flash(customizing?.unitIndex != null ? customizing.unitIndex : builds.length);
    setBuilds((prev) => {
      if (customizing?.unitIndex != null) {
        const next = prev.slice();
        next[customizing.unitIndex] = unit;
        return next;
      }
      return [...prev, unit];
    });
    setCustomizing(null);
    setIsDirty(true);
  };

  const addGarlicBreadUnit = (eligibleItem, variant) => {
    const qtyFixed = eligibleItem.qtyFixed || 1;
    const unit = {
      itemKey: eligibleItem.key,
      itemType: "garlic-bread-choice",
      sideName: variant.sideName,
      qtyFixed,
      summary: qtyFixed > 1 ? `${qtyFixed} ${variant.sideName}s` : variant.sideName,
    };
    flash(builds.length);
    setBuilds((prev) => [...prev, unit]);
    setIsDirty(true);
  };

  // Remove, with a few seconds to take it back.
  const removeWithUndo = (index, title) => {
    const unit = builds[index];
    if (!unit) return;
    removeUnit(index);
    setFlashKey(null);
    clearTimeout(undoTimer.current);
    setUndo({ index, unit, text: `Removed ${title}.` });
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  };

  const undoRemove = () => {
    if (!undo) return;
    clearTimeout(undoTimer.current);
    const { index, unit } = undo;
    setBuilds((prev) => {
      const next = prev.slice();
      next.splice(Math.min(index, next.length), 0, unit);
      return next;
    });
    setUndo(null);
    flash(Math.min(index, builds.length));
  };

  const scrollToChoices = () => {
    choicesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const addToCart = () => {
    let units;
    if (isBundle) {
      if (!bundleIsComplete) return;
      units = Object.entries(bundleItems).map(([slot, unit]) => ({ slot, unit }));
    } else {
      if (!listIsComplete) return;
      units = builds.map((unit) => ({ slot: unit.itemKey, unit }));
    }
    if (units.length) applyDealItems({ dealId: deal.id, ref: openDealRef, units, priceCents: previewCents });
    resetAll();
    onClose();
  };

  const currentConfig = useMemo(() => {
    if (!customizing || !deal) return null;
    if (isBundle) return deal.build[customizing.slotKey];
    return eligibleItems.find((e) => e.key === customizing.key) || null;
  }, [customizing, deal, isBundle, eligibleItems]);

  const currentInitialData = useMemo(() => {
    if (!customizing) return {};
    if (customizing.unitIndex != null) return builds[customizing.unitIndex] || {};
    if (isBundle) return bundleItems[customizing.slotKey] || {};
    return {};
  }, [customizing, builds, isBundle, bundleItems]);

  const handleSubBuilderResult = (payload) => {
    if (isBundle) commitSlot(customizing.slotKey, payload);
    else commitUnit(customizing.key, customizing.itemType, payload);
  };

  // What this deal adds to the order, worked out the same way the cart does
  // (deal price plus any paid extras like extra toppings or dips).
  const previewCents = useMemo(() => {
    if (!deal) return null;
    const ref = openDealRef || "__preview";
    const added = isBundle
      ? Object.entries(bundleItems).map(([slot, unit]) => ({ slot, unit }))
      : builds.map((unit) => ({ slot: unit.itemKey, unit }));
    if (!added.length) return null;
    const newItems = added.map(({ slot, unit }, i) => ({ ...dealUnitToCartItem(deal, slot, unit, ref), id: `__preview${i}` }));
    const res = priceCart([...existingLines, ...newItems], [{ id: ref, dealId: deal.id }], deal.serviceRestriction || service);
    const newTotal = newItems.reduce((n, it) => n + (res.lines[it.id]?.finalCents || 0), 0);
    const existingDelta = existingLines.reduce(
      (n, it) => n + (res.lines[it.id]?.finalCents || 0) - (pricing?.lines?.[it.id]?.finalCents ?? res.lines[it.id]?.finalCents ?? 0),
      0
    );
    return newTotal + existingDelta;
  }, [deal, openDealRef, isBundle, bundleItems, builds, existingLines, service, pricing]);

  if (!deal) return null;

  // ---- Words for the screen ----
  const bundleSlots = isBundle ? deal.items || [] : [];
  const bundleDone = bundleSlots.filter(bundleSlotComplete).length;
  const slotTitle = (key) => deal.build?.[key]?.label || key;
  const slotHint = (config = {}) => {
    if (config.itemType === "pizza-byo") {
      const size = pizzaSizeText({ size: config.size });
      const t = Number(config.includedToppings) || 0;
      return `${size} pizza${t ? `, ${t} topping${t === 1 ? "" : "s"}` : ""}`.trim();
    }
    if (config.itemType === "wings") return `${config.count} wings, any flavour`;
    return "";
  };
  // "Build Your Own Medium Pizza" -> "Pizza" for buttons and empty spots
  const shortLabel = (it = {}) => (it.itemType === "pizza-byo" ? "Pizza" : it.label || "Item");
  const itemWord = singleEligible ? shortLabel(singleEligible).toLowerCase() : "item";
  const itemWords = itemWord.endsWith("s") ? itemWord : `${itemWord}s`;
  const needMore = isBundle ? 0 : Math.max(0, minQty - unitCount);
  const headerName = deal.name;
  const headerRule = isBundle
    ? `${formatMoney(deal.price)}. ${deal.subtitle || ""}`.trim()
    : `${formatMoney(deal.price)} each. ${minQty > 1 ? `${minQty} minimum` : "Add as many as you like"}${
        maxQty ? `, ${maxQty} maximum` : ""
      }.`;
  const priceTag = previewCents != null ? ` (${formatMoney(previewCents)})` : "";
  const ctaLabel = isBundle
    ? bundleIsComplete
      ? `Add Deal to Cart${priceTag}`
      : `${bundleSlots.length - bundleDone} more to go`
    : listIsComplete
    ? `${openDealRef ? "Add to Deal" : "Add Deal to Cart"}${priceTag}`
    : unitCount === 0
    ? `Add ${minQty} ${minQty === 1 ? itemWord : itemWords}`
    : `Add ${needMore} more ${needMore === 1 ? itemWord : itemWords}`;


  return (
    <>
      <DebugPizzaOverlay
        open={!!deal}
        onClose={handleCloseWizard}
        mode="portal"
        blockRogue
        freezeChild={false}
        title="Your Deal"
        noTopbarBorder
      >
        <div style={{ padding: "0 0 0.5rem 0" }}>
          <DealHeader name={headerName} rule={headerRule} />

          {isBundle ? (
            <DealStatus ready={bundleIsComplete} step={bundleSlots.indexOf(currentBundleKey) + 1}>
              {bundleIsComplete ? (
                <>
                  Deal ready{previewCents != null ? <>: <b>{formatMoney(previewCents)}.</b></> : "."} Add it to your cart.
                </>
              ) : (
                <>
                  {bundleDone} of {bundleSlots.length} done. <b>Next: {slotTitle(currentBundleKey)}.</b> Tap it below to customize.
                </>
              )}
            </DealStatus>
          ) : (
            <DealStatus ready={listIsComplete} step={Math.min(unitCount + 1, Math.max(minQty, 1))}>
              {listIsComplete ? (
                <>
                  Deal ready: <b>{unitCount} {unitCount === 1 ? itemWord : itemWords}
                  {previewCents != null && !openDealRef ? ` for ${formatMoney(previewCents)}` : ""}.</b>{" "}
                  {listAtMax ? "Add it to your cart." : "Add more, or add it to your cart."}
                </>
              ) : unitCount === 0 ? (
                <>
                  Pick {minQty > 1 ? `at least ${minQty} ${itemWords}` : `your ${itemWord}`}
                  {singleEligible ? ". Tap it below to customize." : " from the list below."}
                </>
              ) : (
                <>
                  {unitCount} {unitCount === 1 ? itemWord : itemWords} added. <b>Add {needMore} more</b> to get the deal price.
                </>
              )}
            </DealStatus>
          )}

          <DealSectionTitle>In your deal</DealSectionTitle>

          {/* ===== Fixed deals: every spot from the start ===== */}
          {isBundle &&
            bundleSlots.map((key, idx) => {
              const config = deal.build[key];
              const unit = bundleItems[key];
              const inCart = !unit && existingSlots.has(key);
              if (unit) {
                const t = dealCardText(unit, config.label || key);
                return (
                  <DealItemCard
                    key={key}
                    n={idx + 1}
                    img={itemImage(config)}
                    title={config.itemType === "pizza-byo" ? `${config.label || key}: ${t.title.replace(/ Pizza$/, "")}` : t.title}
                    details={t.details}
                    flash={flashKey === key}
                    onEdit={() => startSlot(key)}
                  />
                );
              }
              if (inCart) {
                return <DealItemCard key={key} n={idx + 1} img={itemImage(config)} title={slotTitle(key)} details="Already in your cart" />;
              }
              return (
                <DealEmptyCard
                  key={key}
                  n={idx + 1}
                  title={slotTitle(key)}
                  hint={slotHint(config)}
                  next={key === currentBundleKey}
                  onClick={() => startSlot(key)}
                  action="Customize"
                />
              );
            })}

          {/* ===== Pick-from-a-list deals ===== */}
          {!isBundle && (
            <>
              {builds.map((u, i) => {
                const config = eligibleItems.find((e) => e.key === u.itemKey) || {};
                const t = dealCardText(u, shortLabel(config));
                return (
                  <DealItemCard
                    key={i}
                    n={existingUnits + i + 1}
                    img={itemImage(config)}
                    title={t.title}
                    details={t.details}
                    flash={flashKey === i}
                    onEdit={u.itemType !== "garlic-bread-choice" ? () => startEditUnit(i) : undefined}
                    onRemove={() => removeWithUndo(i, t.title)}
                  />
                );
              })}
              {Array.from({ length: needMore }).map((_, j) => {
                const n = unitCount + j + 1;
                return (
                  <DealEmptyCard
                    key={`empty${j}`}
                    n={n}
                    title={singleEligible ? `${shortLabel(singleEligible)} ${n}` : `Item ${n}`}
                    hint={singleEligible ? slotHint(singleEligible) : "Pick one from the list below"}
                    next={j === 0}
                    onClick={singleEligible ? () => startNewUnit(singleEligible) : scrollToChoices}
                    action={singleEligible ? "Customize" : "Choose"}
                  />
                );
              })}
              {needMore === 0 && !listAtMax && (
                <DealEmptyCard
                  optional
                  title={`Add another ${singleEligible ? shortLabel(singleEligible).toLowerCase() : "item"}`}
                  hint={`${formatMoney(deal.price)} each${maxQty ? `, up to ${maxQty}` : ""}. Your deal is already set.`}
                  onClick={singleEligible ? () => startNewUnit(singleEligible) : scrollToChoices}
                  action={singleEligible ? "Add" : "Choose"}
                />
              )}

              {/* the menu of things this deal allows (not needed when there's only one) */}
              {!singleEligible && !listAtMax && (
                <div ref={choicesRef}>
                  <DealSectionTitle>Choose an item</DealSectionTitle>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginBottom: "0.5rem" }}>
                    {eligibleItems.map((it) => {
                      const expanded = openCategoryKey === it.key;
                      return (
                        <div key={it.key}>
                          <button
                            type="button"
                            onClick={() => setOpenCategoryKey((k) => (k === it.key ? null : it.key))}
                            aria-expanded={expanded}
                            style={{
                              position: "relative",
                              width: "100%",
                              padding: "0.9rem 2.5rem",
                              background: "#000",
                              color: "#fff",
                              border: `1.5px solid ${BORDER}`,
                              fontWeight: 900,
                              textTransform: "uppercase",
                              fontFamily: "var(--font-display)",
                              cursor: "pointer",
                              textAlign: "center",
                            }}
                          >
                            <span>{it.categoryLabel || it.label}</span>
                            <span style={{ position: "absolute", right: 16, top: "50%", transform: "translateY(-50%)" }}>
                              {expanded ? "▼" : "▶"}
                            </span>
                          </button>
                          {expanded && (
                            <div style={{ padding: "1rem", background: BG, border: `1.5px solid ${BORDER}`, borderTop: "none", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                              <ItemThumb src={itemImage(it)} size={56} />
                              {it.itemType === "garlic-bread-choice" ? (
                                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                                  {it.variants.map((v) => (
                                    <button key={v.sideName} type="button" className="dk-btn dk-btn--edit" onClick={() => addGarlicBreadUnit(it, v)}>
                                      + {v.label}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <button type="button" className="dk-btn dk-btn--edit" onClick={() => startNewUnit(it)}>
                                  + Add {shortLabel(it)}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          <DealUndoToast text={undo?.text} onUndo={undoRemove} />

          <DealCta
            enabled={isBundle ? bundleIsComplete : listIsComplete}
            onClick={addToCart}
            label={ctaLabel}
            sub={!isBundle && listIsComplete && !listAtMax ? "You can still add more items" : null}
          />
          <button type="button" onClick={handleCloseWizard} style={removeCouponLink}>
            {openDealRef ? "Cancel" : "Remove Coupon"}
          </button>
        </div>
      </DebugPizzaOverlay>

      <DealSubBuilder
        itemType={customizing?.itemType || null}
        config={currentConfig}
        toppingPool={
          isBundle && customizing
            ? bundleToppingPool(
                deal,
                customizing.slotKey,
                (k) => bundleItems[k] || existingLines.find((it) => it.deal?.slot === k)
              )
            : null
        }
        initialData={currentInitialData}
        onSave={handleSubBuilderResult}
        onClose={() => setCustomizing(null)}
      />

      {/* ===== Discard confirmation ===== */}
      {pendingClose && (
        <div className="rs-confirm">
          <div className="rs-confirm__panel">
            <div className="rs-confirm__title">Discard coupon?</div>
            <div className="rs-confirm__body">
              You've picked items for this coupon. If you close now, they won't be added.
            </div>
            <div className="rs-confirm__actions">
              <button type="button" className="rs-btn rs-btn--ghost" onClick={() => setPendingClose(null)}>
                Keep editing
              </button>
              <button
                type="button"
                className="rs-btn rs-btn--danger"
                onClick={() => {
                  const fn = pendingClose;
                  setPendingClose(null);
                  fn?.();
                }}
              >
                Discard coupon
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .rs-confirm {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.38);
          z-index: 4000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1.25rem;
        }
        .rs-confirm__panel {
          background: #fff;
          width: min(420px, 100%);
          border: 1px solid rgba(0, 0, 0, 0.08);
          box-shadow: 0 14px 40px rgba(0, 0, 0, 0.16);
          border-radius: 10px;
          padding: 1.1rem 1.2rem 1rem;
          font-family: var(--font-body, Inter, system-ui, sans-serif);
        }
        .rs-confirm__title {
          font-family: var(--font-heading, Oswald, sans-serif);
          text-transform: uppercase; /* Red Stone Face has lowercase; headings stay caps */
          font-size: 1.15rem;
          font-weight: 800;
          margin-bottom: 0.35rem;
        }
        .rs-confirm__body {
          font-size: var(--fs-min);
          color: #333;
          margin-bottom: 0.9rem;
        }
        .rs-confirm__actions {
          display: flex;
          justify-content: flex-end;
          gap: 0.55rem;
        }
        .rs-btn {
          border: none;
          border-radius: 6px;
          font-weight: 700;
          padding: 0.4rem 0.9rem;
          cursor: pointer;
          font-family: var(--font-heading, Oswald, sans-serif);
          text-transform: uppercase;
          letter-spacing: 0.3px;
        }
        .rs-btn--ghost {
          background: #f5f5f5;
          color: #222;
        }
        .rs-btn--ghost:hover {
          background: #eaeaea;
        }
        .rs-btn--danger {
          background: ${RED};
          color: #fff;
        }
        .rs-btn--danger:hover {
          filter: brightness(0.97);
        }
      `}</style>
    </>
  );
}

// The item builder for one deal item (pizza / wings / side), opened over
// the coupon wizard or straight from the cart when editing a coupon item.
// Each builder is locked to what the deal allows (size, piece count...).
function DealSubBuilder({ itemType, config, initialData, onSave, onClose, toppingPool = null }) {
  return (
    <>
      <DebugPizzaOverlay open={itemType === "pizza-byo"} onClose={onClose} mode="portal" blockRogue>
        {itemType === "pizza-byo" && config && (
          <PizzaBuilder
            initialData={initialData}
            includedToppings={config.includedToppings}
            toppingPool={toppingPool}
            lockedSize={config.size}
            allowSizeChoice={false}
            forceResponsiveStack
            onSave={(data) => {
              const size = config.size;
              const crust = data.crust;
              const toppings = Array.isArray(data.toppings)
                ? data.toppings
                : Array.isArray(data.selectedToppings)
                ? data.selectedToppings
                : [];
              const summary = describePizzaFull({ ...data, size, crust, toppings });
              onSave({ ...data, size, crust, toppings, summary });
            }}
          />
        )}
      </DebugPizzaOverlay>

      <DebugPizzaOverlay open={itemType === "wings"} onClose={onClose} mode="portal" blockRogue>
        {itemType === "wings" && config && (
          <div style={{ padding: "1rem" }}>
            <WingsBuilder
              initialData={initialData}
              lockedCount={config.count}
              allowCountChoice={false}
              pieceOptions={[config.count]}
              allowQtyChange={false}
              forceResponsiveStack
              addToCartDirect={false}
              onClose={onClose}
              onAdd={onSave}
            />
          </div>
        )}
      </DebugPizzaOverlay>

      <DebugPizzaOverlay open={itemType === "side"} onClose={onClose} mode="portal" blockRogue>
        {itemType === "side" && config && (
          <SideBuilder
            side={config.sideName}
            lockedSize={config.lockedSize || null}
            allowSizeChoice={!config.lockedSize}
            initialData={initialData}
            addToCartDirect={false}
            onClose={onClose}
            onAdd={onSave}
          />
        )}
      </DebugPizzaOverlay>
    </>
  );
}

// "Edit" on a cart item that belongs to a coupon: reopens that item's
// builder locked to the deal's rules, and keeps it on the coupon.
export function DealItemEditor({ item, onClose }) {
  const { updateItem, appliedDeals, items: cartItems } = useCart();
  const ref = item?.deal?.ref;
  const slot = item?.deal?.slot;
  const inst = (appliedDeals || []).find((d) => d.id === ref);
  const deal = inst ? findDealById(inst.dealId) : null;
  const config = dealSlotConfig(deal, slot);
  if (!item || !config) return null;

  const save = (payload) => {
    const { itemKey, itemType, lineSubtotalCents, ...rest } = payload || {};
    updateItem(item.id, { ...rest, qty: item.qty, deal: item.deal });
    onClose();
  };

  // 2 Cheesy Garlic Breads: just pick with or without cheese.
  if (config.itemType === "garlic-bread-choice") {
    return (
      <DebugPizzaOverlay open onClose={onClose} mode="portal" blockRogue title={config.label}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "1rem 0 1.5rem" }}>
          {(config.variants || []).map((v) => (
            <button
              key={v.sideName}
              type="button"
              className={`rs-pill-btn${item.name === v.sideName ? "" : " rs-pill-btn--outline"}`}
              onClick={() =>
                save({
                  ...item,
                  name: v.sideName,
                  side: v.sideName,
                  summary: `${config.qtyFixed || 1} × ${v.sideName}`,
                })
              }
            >
              {v.label}
            </button>
          ))}
        </div>
      </DebugPizzaOverlay>
    );
  }

  return (
    <DealSubBuilder
      itemType={config.itemType}
      config={config}
      toppingPool={bundleToppingPool(deal, slot, (k) =>
        (cartItems || []).find((it) => it?.deal?.ref === ref && it.deal.slot === k)
      )}
      initialData={item}
      onSave={save}
      onClose={onClose}
    />
  );
}
