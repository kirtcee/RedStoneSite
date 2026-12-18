// pages/checkout.js
import { rememberAddress } from "../utils/savedAddresses";
import { addressText, addressDetailLines } from "../utils/orderText";
import React, { useEffect, useRef, useState } from "react";

// The checkout details (name, phone, email, payment choice) are kept in
// sessionStorage, so going back to the cart or menu and returning doesn't
// erase them. sessionStorage is only for this browser tab and is cleared
// when the tab is closed. Card numbers are never stored (Stripe holds them).
const SAVED_FORM_KEY = "rs_checkout_form";
// name, email and phone, remembered on this device after an order so the
// next checkout is already filled in ("Not you?" clears them)
const SAVED_CONTACT_KEY = "rs_contact";
const CONTACT_KEYS = ["firstName", "lastName", "email", "phone"];
const EMPTY_FORM = { firstName: "", lastName: "", email: "", phone: "", payment: "", doorPay: "", cashGiven: "" };
import Link from "next/link";
import { useRouter } from "next/router";
import { useCart } from "../components/CartSystem";
import OrderTotals, { useOrderTotals } from "../components/OrderTotals";
import { priceLineItem, formatMoney, describePizzaFull, describeByoPizzaHeading, describeByoPizzaSections, namedPizzaTitle } from "../components/Pricing";
import { comboNameFor, comboItemLabel } from "../utils/comboCatalog";
import { findDealById } from "../utils/dealCatalog";
import { saveOrder, startCardPayment, finalizeCardPayment, friendlyOrderError } from "../utils/saveOrder";
import StripeCardPayment from "../components/StripeCardPayment";
import SchedulePickerOverlay from "../components/SchedulePickerOverlay";
import { DELIVERY_MINIMUM_CENTS, TIP_PERCENTS, tipAllowed, tipCentsFor, payLaterAllowed, PAY_LATER_MAX_CENTS } from "../utils/orderRules";
import useWaitTimes from "../hooks/useWaitTimes";
import { track } from "../utils/analytics";
import { trackInitiateCheckout } from "../components/AdTracking";
import { getAttribution } from "../utils/attribution";
import { loadRecaptcha, recaptchaToken, RECAPTCHA_SITE_KEY } from "../utils/recaptcha";
import {
  canOrderNow,
  nextOpening,
  scheduleProblem,
  formatClock,
  closedNowText,
  torontoToDate,
} from "../utils/storeHours";
import { holdCardFor } from "../utils/orderTiming";
import useOrderingStatus from "../hooks/useOrderingStatus";
import { soldOutIn } from "../utils/availability";


// Shown under the page title (same numbers as the menu page estimate)
const CARRYOUT_ADDRESS = "576 Concession Street";

// Recomputes from the item's raw fields rather than trusting a possibly
// stale stored `.summary` string, so formatting stays consistent even for
// items added before a summary-format change.
function describeItem(item) {
  if (!item) return "";
  if (item.type === "pizza-byo") return describePizzaFull(item);
  if (item.type === "pizza-specialty") {
    const sizeLabel =
      ({ "10": "Small", "12": "Medium", "14": "Large", "16": "X-Large" }[String(item.size)] ||
        `${item.size}"`);
    return [sizeLabel, item.crust].filter(Boolean).join(" ");
  }
  if (item.type === "wings") {
    const dipBits = Object.entries(item.dips || {})
      .filter(([, q]) => Number(q) > 0)
      .map(([k, v]) => `${k} × ${v}`);
    // "6-piece, Hot, Sauced & Tossed" then dips on their own line
    return [
      [`${item.count}-piece`, item.sauce, item.serveStyle].filter(Boolean).join(", "),
      dipBits.length ? `Dips: ${dipBits.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (item.type === "side") return item.summary || item.name || "Side";
  if (item.type === "special") return item.summary || item.name || "Special";
  return item.summary || "";
}

function itemTitle(item) {
  return (
    // Signature / Specialty pizzas with their size: 'Large 14" Bourbon'
    namedPizzaTitle(item || {}) ||
    item?.pizzaName ||
    // See pages/cart.js's itemTitle for why: .name doubles as the
    // priceSide() lookup key for sides ("Onion Rings (Medium)"), not the
    // customer-facing size — build the label from .side/.size instead.
    (item?.type === "side" && item?.side ? `${item.side}${item.size ? ` (${item.size})` : ""}` : null) ||
    item?.name ||
    (item?.type === "pizza-byo" ? describeByoPizzaHeading(item) : null) ||
    (item?.type === "combo" ? comboNameFor(item.comboId) : null) ||
    (item?.type === "wings" ? `${item.count || ""} Wings`.trim() : null) ||
    (item?.type === "drinks-dips" ? item.categoryLabel || "Drinks & Dips" : null) ||
    "Menu Item"
  );
}

// Name of the coupon a cart line belongs to (if that coupon is on the order).
function couponNameFor(cart, item) {
  const ref = item?.deal?.ref;
  if (!ref) return null;
  const inst = (cart?.appliedDeals || []).find((d) => d.id === ref);
  return inst ? findDealById(inst.dealId)?.name || null : null;
}

function formatAddress(addr) {
  if (!addr) return "Enter address";
  return addressText(addr);
}

// Options under an item name (toppings, combo parts, etc.)
function itemOptionRows(item) {
  if (item?.type === "combo" && item?.meta?.items)
    return Object.entries(item.meta.items).map(([k, c]) => `${comboItemLabel(k)}: ${c?.summary || "Not customized yet"}`);
  if (item?.type === "pizza-byo") {
    // Left / Right / Whole, one line each (see describeByoPizzaSections)
    return describeByoPizzaSections(item).map((sec) => ({ label: sec.label, text: sec.text }));
  }
  const d = describeItem(item);
  return d ? [d] : [];
}

function formatSchedule(date, time) {
  if (!date || !time) return null;
  // a Toronto date and time, shown as "Sat, Dec 5 at 11:00 AM" on any device
  const [y, m, dd] = String(date).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const [hh, mm] = String(time).split(":").map(Number);
  if (!y || Number.isNaN(hh)) return null;
  return `${day} at ${formatClock(hh * 60 + mm)}`;
}

// ---- Form fields ----
const FIELDS = [
  { key: "firstName", label: "First Name", type: "text", autoComplete: "given-name" },
  { key: "lastName", label: "Last Name", type: "text", autoComplete: "family-name" },
  { key: "email", label: "Email Address", type: "email", autoComplete: "email", inputMode: "email" },
  { key: "phone", label: "Callback Phone Number", type: "tel", autoComplete: "tel", inputMode: "numeric" },
];

// Callback phone: digits only, max 10, shown as (905) 555-1234 while typing.
// The closing bracket appears with the 4th digit, so backspacing never gets
// stuck on the ") " formatting. A pasted leading +1 / 1 country code is
// dropped.
function formatPhone(input) {
  let d = String(input || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  d = d.slice(0, 10);
  if (!d) return "";
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// "$50", "50.00" -> cents (null if it isn't a usable amount)
function dollarsToCents(s) {
  const t = String(s || "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

// ctx: { doorPayOn, totalCents } for the Pay at Door questions
function validate(form, ctx = {}) {
  const errors = {};
  for (const f of FIELDS) {
    if (!String(form[f.key] || "").trim()) errors[f.key] = "This field is required.";
  }
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }
  if (!errors.phone && form.phone.replace(/\D/g, "").length !== 10) {
    errors.phone = "Please enter a 10-digit phone number.";
  }
  if (!form.payment) errors.payment = "This field is required.";
  if (ctx.doorPayOn) {
    if (!form.doorPay) errors.doorPay = "Please choose cash or card.";
    else if (form.doorPay === "cash" && String(form.cashGiven || "").trim()) {
      const c = dollarsToCents(form.cashGiven);
      if (c == null) errors.cashGiven = "Please enter an amount, like 50 or 60.00.";
      else if (c < ctx.totalCents) errors.cashGiven = `That's less than the total (${formatMoney(ctx.totalCents)}).`;
    }
  }
  return errors;
}

function Field({ field, value, error, onChange, inputRef }) {
  const id = `co-${field.key}`;
  return (
    <div className={`co-field${error ? " has-error" : ""}`}>
      <label htmlFor={id} className="co-label">
        <span className="co-req" aria-hidden="true">*</span> {field.label}:
      </label>
      <input
        ref={inputRef}
        id={id}
        className="co-input"
        type={field.type}
        inputMode={field.inputMode}
        autoComplete={field.autoComplete}
        value={value}
        onChange={(e) => onChange(field.key, e.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        aria-required="true"
      />
      {error && (
        <div id={`${id}-err`} className="co-error">
          {error}
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  const router = useRouter();
  const cart = useCart();
  const items = cart?.items || [];
  const { service, deliveryAddress, isServiceConfirmed, openServiceGate, orderTiming, scheduleDate, scheduleTime } =
    cart || {};
  const totals = useOrderTotals();
  const READY_MINUTES = useWaitTimes(); // the kitchen's current carryout / delivery times

  // Store hours (utils/storeHours.js). Worked out after the page loads so
  // the server render and the browser agree.
  const ordering = useOrderingStatus(); // kitchen pause / closed days, live
  // invisible bot check: load Google's script on this page only
  useEffect(() => {
    loadRecaptcha();
  }, []);
  const [hoursCheck, setHoursCheck] = useState({ closedNow: false, badSchedule: false, opens: null, text: "" });
  useEffect(() => {
    const check = () =>
      setHoursCheck({
        closedNow: orderTiming !== "later" && !canOrderNow(),
        badSchedule: orderTiming === "later" && !!scheduleProblem(scheduleDate, scheduleTime),
        opens: nextOpening(),
        text: closedNowText(),
      });
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [orderTiming, scheduleDate, scheduleTime, ordering.rev]);
  // ad platforms: "started checkout", once per visit to this page
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !items.length || totals?.total == null) return;
    checkoutTracked.current = true;
    trackInitiateCheckout(totals.total, items.length);
  }, [items.length, totals?.total]);

  // what an order looked like, for analytics (no personal details)
  const orderStats = (payment) => ({
    payment,
    service,
    timing: orderTiming,
    total_cents: totals?.total ?? null,
    items: items.length,
  });
  // the store-closed / bad-time notice was shown
  useEffect(() => {
    if (hoursCheck.closedNow) track("store_closed_shown");
    if (hoursCheck.badSchedule) track("bad_schedule_shown");
  }, [hoursCheck.closedNow, hoursCheck.badSchedule]);
  useEffect(() => {
    if (cart?.deliveryTooFar) track("delivery_too_far_shown");
  }, [cart?.deliveryTooFar]);
  // "Pick a time" popup (closed now, or their scheduled time doesn't work)
  const [pickerOpen, setPickerOpen] = useState(false);
  const scheduleNext = () => {
    track("schedule_for_later_clicked");
    setPickerOpen(true);
  };

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [remembered, setRemembered] = useState(false); // details filled in from an earlier order
  const [cardMethod, setCardMethod] = useState("card"); // the Pay Now tab picked: card, apple_pay, google_pay
  const forgetContact = () => {
    try {
      localStorage.removeItem(SAVED_CONTACT_KEY);
    } catch {}
    setRemembered(false);
    setForm((f) => ({ ...f, firstName: "", lastName: "", email: "", phone: "" }));
  };
  // Read the saved details once the page has loaded (not during the server
  // render, so the page doesn't flash), then save every change.
  const formLoaded = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SAVED_FORM_KEY) || "null");
      const clean = {};
      // details from an earlier order on this device, then anything typed in this visit
      const known = JSON.parse(localStorage.getItem(SAVED_CONTACT_KEY) || "null");
      if (known && typeof known === "object") {
        for (const k of CONTACT_KEYS) if (typeof known[k] === "string" && known[k]) clean[k] = known[k];
        if (Object.keys(clean).length) setRemembered(true);
      }
      if (saved && typeof saved === "object") {
        for (const k of Object.keys(EMPTY_FORM)) if (typeof saved[k] === "string" && saved[k] !== "") clean[k] = saved[k];
      }
      setForm((f) => ({ ...f, ...clean }));
    } catch {
      // private browsing or storage blocked: the form just starts empty
    }
    formLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!formLoaded.current) return;
    try {
      sessionStorage.setItem(SAVED_FORM_KEY, JSON.stringify(form));
    } catch {
      // storage blocked: nothing to do
    }
  }, [form]);
  const [errors, setErrors] = useState({});
  const [placing, setPlacing] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const fieldRefs = useRef({});
  const cardRef = useRef(null); // the Stripe card form (Pay Now)

  const update = (key, rawValue) => {
    const value = key === "phone" ? formatPhone(rawValue) : rawValue;
    setForm((f) => ({ ...f, [key]: value }));
    // clear that field's error as soon as they fix it
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Same "pay when you get it" option either way, worded for the service.
  const isDelivery = service === "delivery";
  const payLaterLabel = isDelivery ? "Pay at Door" : "Pay at Store";

  const scheduleText = orderTiming === "later" ? formatSchedule(scheduleDate, scheduleTime) : null;
  // the card is held and charged on Accept, unless it's scheduled too far ahead
  const cardHold = holdCardFor(orderTiming === "later" ? torontoToDate(scheduleDate, scheduleTime)?.getTime() : Date.now());

  // ---- Driver tip (delivery + Pay Now only, utils/orderRules.js) ----
  const tipOn = tipAllowed(isDelivery ? "Delivery" : "Carryout", form.payment);
  const [tipChoice, setTipChoice] = useState({ kind: "none" });
  const [customTip, setCustomTip] = useState("");
  const tipCents = !tipOn
    ? 0
    : tipChoice.kind === "custom"
    ? tipCentsFor({ kind: "custom", cents: dollarsToCents(customTip) || 0 }, totals.subtotal)
    : tipCentsFor(tipChoice, totals.subtotal);
  const grandTotal = totals.total + tipCents;
  // ---- Pay at Door: cash or card ----
  const doorPayOn = isDelivery && form.payment === "store";
  // Prank protection: orders over $70 can't be paid in person
  const payLaterOk = payLaterAllowed(totals.total);
  useEffect(() => {
    if (!payLaterOk && form.payment === "store") update("payment", "card");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payLaterOk]);

  const handlePlaceOrder = async () => {
    if (placing) return;
    setSubmitError(null);
    if (!isServiceConfirmed) {
      openServiceGate?.();
      return;
    }
    // Address too far to price online: the notice above the button explains.
    if (cart?.deliveryTooFar) return;
    // Closed, or the scheduled time isn't valid: ask them to pick a time.
    if (hoursCheck.closedNow || hoursCheck.badSchedule) {
      setPickerOpen(true);
      return;
    }
    // Something sold out since it was added: same popup as the cart
    if (items.some((it) => soldOutIn(it, cart?.soldOut).length)) {
      cart.goToCheckout?.(); // shows the sold-out popup
      return;
    }
    // Delivery minimum (utils/orderRules.js): show what's missing instead.
    if (cart?.deliveryShortCents > 0) {
      cart.openMinGate?.();
      return;
    }
    const found = validate(form, { doorPayOn, totalCents: grandTotal });
    setErrors(found);
    const firstBad = [...FIELDS.map((f) => f.key), "payment", "doorPay", "cashGiven"].find((k) => found[k]);
    if (firstBad) {
      const el = fieldRefs.current[firstBad];
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (el?.focus) setTimeout(() => el.focus({ preventScroll: true }), 350);
      return;
    }

    setPlacing(true);
    try {
      localStorage.setItem(
        SAVED_CONTACT_KEY,
        JSON.stringify(Object.fromEntries(CONTACT_KEYS.map((k) => [k, String(form[k] || "").trim()])))
      );
    } catch {
      // storage blocked: they'll type it next time
    }
    const serviceMethod = service === "delivery" ? "Delivery" : "Carryout";
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const orderData = {
      items,
      appliedDeals: cart?.appliedDeals || [],
      serviceMethod,
      orderTiming,
      schedule: orderTiming === "later" ? { date: scheduleDate, time: scheduleTime } : { date: null, time: null },
      location: CARRYOUT_ADDRESS,
      deliveryAddress: serviceMethod === "Delivery" ? deliveryAddress || null : null,
      contact: {
        name: `${firstName} ${lastName}`.trim(),
        firstName,
        lastName,
        email: form.email.trim(),
        phone: form.phone.trim(),
      },
      paymentMethod: form.payment,
      attribution: getAttribution(), // where they came from (utils/attribution.js)
      ...(String(cart?.orderNote || "").trim() ? { orderNote: cart.orderNote.trim() } : {}),
      ...(tipOn && tipCents > 0 ? { tipCents } : {}),
      ...(doorPayOn
        ? {
            doorPayment: {
              method: form.doorPay,
              cashGivenCents: form.doorPay === "cash" ? dollarsToCents(form.cashGiven) : null,
            },
          }
        : {}),
    };

    // ---- Pay Now: card through Stripe ----
    if (form.payment === "card") {
      const result = await cardRef.current?.pay({
        createPayment: async () => startCardPayment({ ...orderData, recaptchaToken: await recaptchaToken() }),
        billing: {
          name: orderData.contact.name,
          email: orderData.contact.email || undefined,
          phone: orderData.contact.phone,
        },
        // Only used by payment types that send the customer to their bank's
        // site; they come back to the confirmation page, which finishes up.
        returnUrlFor: (orderId) => {
          try {
            sessionStorage.setItem("rs_card_order", orderId);
          } catch {}
          return `${window.location.origin}/order-confirmation?orderId=${orderId}&card=1`;
        },
      });
      if (!result) {
        setPlacing(false);
        setSubmitError("The card form is still loading. Please try again.");
        return;
      }
      if (result.error) {
        setPlacing(false);
        // Card problems show inside the card form too; keep the message here
        // so it's visible next to the button.
        setSubmitError(result.error);
        track("order_failed", { payment: "card", reason: String(result.error).match(/Code: ([^)]+)/)?.[1] || "card_error" });
        if (result.field) fieldRefs.current.payment?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const status = await finalizeCardPayment(result.orderId);
      if (serviceMethod === "Delivery" && deliveryAddress) rememberAddress(deliveryAddress);
      track("order_placed", orderStats("card"));
      cart?.clearCart?.();
      router.replace(`/order-confirmation?orderId=${result.orderId}&card=1${status === "paid" ? "" : "&check=1"}`);
      return;
    }

    // ---- Pay at Store / Pay at Door ----
    const id = await saveOrder({ ...orderData, recaptchaToken: await recaptchaToken() });
    setPlacing(false);
    if (!id) {
      // The short code in brackets tells us which step failed.
      setSubmitError(friendlyOrderError(saveOrder.lastError));
      track("order_failed", { payment: "store", reason: String(saveOrder.lastError || "error").split(":")[0] });
      return;
    }
    if (serviceMethod === "Delivery" && deliveryAddress) rememberAddress(deliveryAddress);
    cart?.clearCart?.();
    track("order_placed", orderStats("store"));
    router.replace(`/order-confirmation?orderId=${id}`);
  };

  return (
    <main className="page page--checkout">
      <div className="container co-wrap">
        <h1 className="menu-title co-title">Checkout</h1>

        {/* Carryout / delivery line */}
        <p className="co-sub">
          {!isServiceConfirmed ? (
            <>
              No order method selected yet.{" "}
              <button type="button" className="co-sub__link" onClick={() => openServiceGate?.()}>
                Choose carryout or delivery
              </button>
            </>
          ) : service === "delivery" ? (
            <>
              <strong>Delivery</strong> to <strong>{formatAddress(deliveryAddress)}</strong>
              {addressDetailLines(deliveryAddress).map((l) => (
                <span key={l}>
                  <br />
                  {l}
                </span>
              ))}
              <br />
              {scheduleText ? (
                <>Your order will be delivered <strong>{scheduleText}</strong>.</>
              ) : (
                <>
                  Estimated delivery: about <strong>{READY_MINUTES.delivery} minutes</strong>. Your exact
                  time is confirmed when the store accepts your order.
                </>
              )}
            </>
          ) : (
            <>
              <strong>Carryout</strong> from <strong>{CARRYOUT_ADDRESS}</strong>
              <br />
              {scheduleText ? (
                <>Your order will be ready <strong>{scheduleText}</strong>.</>
              ) : (
                <>
                  Estimated ready time: about <strong>{READY_MINUTES.carryout} minutes</strong>. Your exact
                  time is confirmed when the store accepts your order.
                </>
              )}
            </>
          )}
        </p>

        {!cart?.isLoaded ? (
          <div className="co-empty">Loading your cart…</div>
        ) : items.length === 0 ? (
          <div className="co-empty">
            Your cart is empty. <Link href="/menu">Browse the menu</Link>.
          </div>
        ) : (
          <>
            {/* ---- Total + expandable order summary ---- */}
            <div className={`co-summary${summaryOpen ? " is-open" : ""}`}>
              <button
                type="button"
                className="co-summary__bar"
                onClick={() => setSummaryOpen((v) => !v)}
                aria-expanded={summaryOpen}
                aria-controls="co-summary-panel"
              >
                <span className="co-summary__total">Total: {formatMoney(grandTotal)}</span>
                <span className="co-summary__toggle">
                  <span>
                    {summaryOpen ? "Hide" : "Show"} Order
                    <br />
                    Summary
                  </span>
                  <span className="co-summary__tri" aria-hidden="true" />
                </span>
              </button>

              {summaryOpen && (
                <div id="co-summary-panel" className="co-summary__panel">
                  <div className="co-items">
                    <div className="co-items__head">
                      <span>Item</span>
                      <span>Qty</span>
                      <span>Price</span>
                    </div>
                    <div className="co-items__body">
                      {items.map((it) => (
                        <div key={it.id} className="co-items__row">
                          <div className="co-items__name">
                            <div className="co-items__title">{itemTitle(it)}</div>
                            {itemOptionRows(it).map((t, i) =>
                              typeof t === "string" ? (
                                <div key={i} className="co-items__opt">{t}</div>
                              ) : (
                                <div key={i} className="co-items__opt co-items__opt--sec">
                                  {t.label && <span className="co-items__optLabel">{t.label}: </span>}
                                  {t.text}
                                </div>
                              )
                            )}
                            {it.note && <div className="co-items__opt co-items__note">Note: {it.note}</div>}
                            {couponNameFor(cart, it) && (
                              <div className="co-items__opt co-items__coupon">Coupon: {couponNameFor(cart, it)}</div>
                            )}
                          </div>
                          <span className="co-items__qty">{Math.max(1, Number(it.qty) || 1)}</span>
                          <span className="co-items__price">
                            {formatMoney(cart.pricing?.lines?.[it.id]?.finalCents ?? priceLineItem(it))}
                          </span>
                        </div>
                      ))}
                    </div>
                    {String(cart?.orderNote || "").trim() && (
                      <div className="co-items__orderNote">
                        <strong>Order note:</strong> {cart.orderNote.trim()}
                      </div>
                    )}
                  </div>
                  <div className="co-summary__foot">
                    <Link href="/cart" className="rs-pill-btn co-change">
                      Change Your Order
                    </Link>
                    <OrderTotals tipCents={tipCents} />
                  </div>
                </div>
              )}
            </div>

            {/* ---- 1 of 2: Your information ---- */}
            <section className="co-section">
              <div className="co-section__head">
                <span>Your Information</span>
                <span>1 of 2</span>
              </div>
              <div className="co-section__body">
                {remembered && (
                  <p className="co-remembered">
                    Filled in from your last order.{" "}
                    <button type="button" className="co-remembered__clear" onClick={forgetContact}>
                      Not you? Clear these
                    </button>
                  </p>
                )}
                {FIELDS.map((f) => (
                  <React.Fragment key={f.key}>
                    <Field
                      field={f}
                      value={form[f.key]}
                      error={errors[f.key]}
                      onChange={update}
                      inputRef={(el) => (fieldRefs.current[f.key] = el)}
                    />
                    {f.key === "phone" && (
                      <p className="co-hint">
                        We may need to call you for quality control purposes. Please enter a phone
                        number where we can reach you.
                      </p>
                    )}
                  </React.Fragment>
                ))}
                <p className="co-reqnote">
                  <span className="co-req">*</span>Indicates required field.
                </p>
                {/* deters fake / prank orders */}
                <p className="co-warn">Incorrect details will result in the order being cancelled.</p>
              </div>
            </section>

            {/* ---- 2 of 2: Payment ---- */}
            <section className="co-section">
              <div className="co-section__head">
                <span>Payment Method</span>
                <span>2 of 2</span>
              </div>
              <div className="co-section__body">
                <div className="co-balance">
                  <div className="co-balance__label">Payment Information</div>
                  <div className="co-balance__due">Balance Due: {formatMoney(grandTotal)}</div>
                </div>

                <div
                  className={`co-field co-pay${errors.payment ? " has-error" : ""}`}
                  ref={(el) => (fieldRefs.current.payment = el)}
                  tabIndex={-1}
                  role="radiogroup"
                  aria-labelledby="co-pay-label"
                  aria-required="true"
                  aria-describedby={errors.payment ? "co-pay-err" : undefined}
                >
                  <div id="co-pay-label" className="co-label">
                    <span className="co-req" aria-hidden="true">*</span> Payment Type:
                  </div>
                  {[
                    { value: "store", label: payLaterLabel },
                    { value: "card", label: "Pay Now with Debit or Credit Card" },
                  ].map((o) => (
                    <label key={o.value} className={`co-radio${o.value === "store" && !payLaterOk ? " is-off" : ""}`}>
                      <input
                        type="radio"
                        name="payment"
                        value={o.value}
                        disabled={o.value === "store" && !payLaterOk}
                        checked={form.payment === o.value}
                        onChange={() => {
                          update("payment", o.value);
                          track("payment_method_chosen", { method: o.value });
                        }}
                      />
                      <span>{o.label}</span>
                    </label>
                  ))}
                  {!payLaterOk && (
                    <p className="co-hint co-hint--note">
                      <strong>Note:</strong> Orders over {formatMoney(PAY_LATER_MAX_CENTS)} must be paid online, or call the
                      store at 905-385-9888 to place your order.
                    </p>
                  )}
                  {form.payment === "store" && !isDelivery && (
                    <p className="co-hint co-hint--note">
                      <strong>Note:</strong> At the store you can pay with cash, credit card, debit card or gift card.
                    </p>
                  )}
                  {doorPayOn && (
                    <div
                      className={`co-sub${errors.doorPay || errors.cashGiven ? " has-error" : ""}`}
                      ref={(el) => (fieldRefs.current.doorPay = el)}
                      tabIndex={-1}
                    >
                      <div className="co-sub__label">How will you pay at the door?</div>
                      <div className="co-choices" role="radiogroup" aria-label="How will you pay at the door?">
                        {[
                          ["cash", "Cash"],
                          ["card", "Debit or Credit"],
                        ].map(([v, label]) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={form.doorPay === v}
                            className={`co-choice${form.doorPay === v ? " is-on" : ""}`}
                            onClick={() => update("doorPay", v)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {errors.doorPay && <div className="co-error">{errors.doorPay}</div>}
                      {form.doorPay === "cash" && (
                        <div className="co-cash" ref={(el) => (fieldRefs.current.cashGiven = el)}>
                          <label htmlFor="co-cashGiven" className="co-sub__small">
                            Paying with a bigger bill? Tell us so the driver brings change (optional).
                          </label>
                          <div className="co-money">
                            <span aria-hidden="true">$</span>
                            <input
                              id="co-cashGiven"
                              className="co-input"
                              inputMode="decimal"
                              placeholder={String(Math.ceil(grandTotal / 1000) * 10)}
                              value={form.cashGiven}
                              onChange={(e) => update("cashGiven", e.target.value.replace(/[^\d.]/g, "").slice(0, 8))}
                            />
                          </div>
                          {errors.cashGiven && <div className="co-error">{errors.cashGiven}</div>}
                        </div>
                      )}
                      {form.doorPay === "card" && (
                        <p className="co-sub__small">The driver will bring a card machine for debit or credit.</p>
                      )}
                    </div>
                  )}
                  {tipOn && (
                    <div className="co-sub">
                      <div className="co-sub__label">Tip your driver</div>
                      <div className="co-choices co-choices--tip" role="radiogroup" aria-label="Tip your driver">
                        {TIP_PERCENTS.map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            role="radio"
                            aria-checked={tipChoice.kind === "pct" && tipChoice.pct === pct}
                            className={`co-choice${tipChoice.kind === "pct" && tipChoice.pct === pct ? " is-on" : ""}`}
                            onClick={() => setTipChoice({ kind: "pct", pct })}
                          >
                            {pct}%
                            <span className="co-choice__sub">{formatMoney(tipCentsFor({ kind: "pct", pct }, totals.subtotal))}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          role="radio"
                          aria-checked={tipChoice.kind === "custom"}
                          className={`co-choice${tipChoice.kind === "custom" ? " is-on" : ""}`}
                          onClick={() => setTipChoice({ kind: "custom" })}
                        >
                          Other
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={tipChoice.kind === "none"}
                          className={`co-choice${tipChoice.kind === "none" ? " is-on" : ""}`}
                          onClick={() => setTipChoice({ kind: "none" })}
                        >
                          No Tip
                        </button>
                      </div>
                      {tipChoice.kind === "custom" && (
                        <div className="co-money">
                          <span aria-hidden="true">$</span>
                          <input
                            className="co-input"
                            inputMode="decimal"
                            placeholder="5.00"
                            aria-label="Tip amount in dollars"
                            value={customTip}
                            onChange={(e) => setCustomTip(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))}
                          />
                        </div>
                      )}
                      <p className="co-sub__small">100% of your tip goes to your driver.</p>
                    </div>
                  )}
                  {form.payment === "card" && (
                    <StripeCardPayment ref={cardRef} amountCents={grandTotal} hold={cardHold} onMethodChange={setCardMethod} />
                  )}
                  {/* Stripe's own box only says "another step will appear"; say how to start it */}
                  {form.payment === "card" && (cardMethod === "apple_pay" || cardMethod === "google_pay") && (
                    <p className="co-walletHint">
                      Tap the <strong>Pay with {cardMethod === "apple_pay" ? "Apple Pay" : "Google Pay"}</strong> button below
                      to open {cardMethod === "apple_pay" ? "Apple Pay" : "Google Pay"} and finish paying.
                    </p>
                  )}
                  {errors.payment && (
                    <div id="co-pay-err" className="co-error">
                      {errors.payment}
                    </div>
                  )}
                </div>
                <p className="co-reqnote">
                  <span className="co-req">*</span>Indicates required field.
                </p>
              </div>
            </section>

            {hoursCheck.closedNow && (
              <div className="co-minNote">
                {hoursCheck.text} You can schedule your order for later.{" "}
                <button type="button" className="co-minNote__btn" onClick={scheduleNext}>
                  Schedule for Later
                </button>
              </div>
            )}
            {hoursCheck.badSchedule && (
              <div className="co-minNote">
                We're not open at your scheduled time, or it's too soon. Please pick another time.{" "}
                <button type="button" className="co-minNote__btn" onClick={scheduleNext}>
                  Pick Another Time
                </button>
              </div>
            )}
            {cart?.deliveryTooFar && (
              <div className="co-minNote">
                This address is outside our regular delivery area. Please double-check the address, or call
                us at <a href="tel:+19053859888">905-385-9888</a> and we'll arrange your delivery.{" "}
                <button type="button" className="co-minNote__btn" onClick={() => openServiceGate?.()}>
                  Change address
                </button>
              </div>
            )}
            {cart?.deliveryShortCents > 0 && (
              <div className="co-minNote">
                Delivery orders need at least {formatMoney(DELIVERY_MINIMUM_CENTS)} of food and drinks. Add{" "}
                <strong>{formatMoney(cart.deliveryShortCents)}</strong> more, or switch to carryout.{" "}
                <button type="button" className="co-minNote__btn" onClick={() => cart.openMinGate?.()}>
                  See options
                </button>
              </div>
            )}
            {submitError && <div className="co-submitError">{submitError}</div>}
            <button type="button" className="rs-pill-btn co-place" onClick={handlePlaceOrder} disabled={placing}>
              {placing
                ? form.payment === "card"
                  ? "Processing Payment…"
                  : "Placing Your Order…"
                : form.payment === "card" && cardMethod === "apple_pay"
                ? "Pay with Apple Pay"
                : form.payment === "card" && cardMethod === "google_pay"
                ? "Pay with Google Pay"
                : "Place Your Order"}
            </button>
            <p className="co-legal">
              By placing your order you agree to our <Link href="/terms">Terms of Ordering</Link> and{" "}
              <Link href="/privacy">Privacy Policy</Link>.
            </p>
            {RECAPTCHA_SITE_KEY && (
              <p className="co-legal">
                This site is protected by reCAPTCHA and the Google{" "}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> and{" "}
                <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer">Terms of Service</a> apply.
              </p>
            )}
          </>
        )}
      </div>

      <style jsx>{`
        .co-wrap :global(.co-legal) {
          margin: 10px 0 0;
          text-align: center;
          font-size: var(--fs-sm);
          font-weight: var(--w-medium);
          color: var(--text-brown);
        }
        .co-wrap :global(.co-legal a) {
          color: #8b1a1a;
          font-weight: var(--w-semibold);
        }
        .co-wrap {
          max-width: 820px;
          padding-top: 16px;
          padding-bottom: 40px;
        }
        .co-title {
          text-align: left;
          margin-bottom: 4px;
        }
        /* Whole line in the Red Stone Display text family: Light for the
           sentence, Medium for the key words (<strong>). */
        .co-sub {
          margin: 0 0 16px;
          color: var(--text-brown);
          /* Red Stone Face (variable font) — tweak the two weights below
             in Inspect: any number from 300 (Light) to 950 (ExtraBlack). */
          --sub-weight: 400;      /* the sentence */
          --sub-bold-weight: 600; /* the bold words */
          font-family: var(--font-face);
          font-weight: var(--sub-weight);
          font-size: var(--fs-min);
          line-height: 1.35;
          /* spacing — tweak these two */
          --sub-letter-spacing: 0em; /* space between letters, e.g. 0.02em */
          --sub-word-spacing: 0em;   /* extra space between words, e.g. 0.1em */
          letter-spacing: var(--sub-letter-spacing);
          word-spacing: var(--sub-word-spacing);
        }
        .co-sub strong {
          font-weight: var(--sub-bold-weight);
        }
        .co-sub__link {
          padding: 0;
          border: 0;
          background: none;
          color: var(--text-brown);
          font-weight: 700;
          text-decoration: underline;
          cursor: pointer;
        }
        .co-empty {
          padding: 24px;
          text-align: center;
          color: var(--text-brown);
          background: var(--menu-box-bg);
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
        }
        .co-empty :global(a) {
          color: var(--text-brown);
          font-weight: 700;
          text-decoration: underline;
        }

        /* ----- Total bar + expandable summary ----- */
        .co-summary {
          margin-bottom: 18px;
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          background: #f9f9f9; /* same as the page background */
        }
        .co-summary__bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          width: 100%;
          padding: 14px 16px;
          border: 0;
          background: none;
          cursor: pointer;
          text-align: left;
        }
        .co-summary__total {
          font-family: var(--font-display);
          font-size: 1.7rem;
          line-height: 1;
          color: #000;
          text-transform: uppercase;
        }
        .co-summary__toggle {
          display: flex;
          align-items: center;
          gap: 8px;
          font-family: var(--font-display);
          font-size: var(--fs-min);
          line-height: 1.05;
          text-align: right;
          text-transform: uppercase;
          color: #000;
        }
        .co-summary__tri {
          width: 0;
          height: 0;
          border-left: 7px solid transparent;
          border-right: 7px solid transparent;
          border-top: 10px solid currentColor;
          transition: transform 0.2s ease;
        }
        .co-summary.is-open .co-summary__tri {
          transform: rotate(180deg);
        }
        .co-summary__panel {
          padding: 0 14px 14px;
        }
        .co-items {
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          overflow: hidden;
        }
        .co-items__head,
        .co-items__row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 44px 72px;
          column-gap: 10px;
        }
        .co-items__head {
          padding: 0.65rem 0.8rem;
          background: #000;
          color: #fff;
          font-family: var(--font-heading);
          font-size: var(--fs-min);
          line-height: 1;
          text-transform: uppercase;
        }
        .co-items__head span:nth-child(2) {
          text-align: center;
        }
        .co-items__head span:nth-child(3) {
          text-align: right;
        }
        .co-items__body {
          background: #fefaf6;
          padding: 0 0.8rem;
        }
        .co-items__row {
          padding: 10px 0;
          border-bottom: 1px solid var(--menu-box-border);
          align-items: start;
        }
        .co-items__row:last-child {
          border-bottom: 0;
        }
        /* item name in Red Stone Display (caps-only), like the cart */
        .co-items__title {
          font-family: var(--font-display);
          font-weight: 400;
          font-size: var(--fs-min);
          line-height: 1.1;
          letter-spacing: 0.02em;
          text-transform: uppercase;
          color: #000;
          margin-bottom: 2px;
        }
        .co-items__opt {
          white-space: pre-line; /* item details can run over several lines */
          font-family: var(--font-display-text); /* Red Stone Display Medium */
          font-weight: 400;
          font-size: var(--fs-min);
          line-height: 1.35;
          color: var(--text-brown);
          overflow-wrap: anywhere;
        }
        .co-items__coupon {
          margin-top: 4px;
          font-family: var(--font-display);
          font-size: var(--fs-min);
          letter-spacing: 0.03em;
          text-transform: uppercase;
          color: #e31837;
        }
        .co-items__opt--sec + .co-items__opt--sec {
          margin-top: 4px; /* a little space between Left / Right / Whole */
        }
        /* Left: / Right: / Whole: labels — Red Stone Display Medium, black */
        .co-items__optLabel {
          font-weight: 400;
          color: #000;
        }
        .co-items__qty {
          text-align: center;
          color: var(--text-brown);
          font-weight: 700;
        }
        .co-items__price {
          text-align: right;
          color: var(--text-brown);
          font-weight: 700;
        }
        .co-summary__foot {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
          margin-top: 12px;
        }
        /* totals keep their width; the button takes what's left */
        .co-summary__foot :global(.order-totals) {
          flex: 0 0 auto;
        }
        .co-summary__foot :global(.co-change) {
          flex: 0 1 auto;
          padding: 0.55rem 1.1rem;
          font-size: var(--fs-min);
        }

        /* ----- Numbered sections ----- */
        .co-section {
          margin-bottom: 18px;
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          overflow: hidden;
        }
        .co-section__head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 0.75rem 0.9rem;
          background: #000;
          color: #fff;
          font-family: var(--font-heading);
          font-size: 1.3rem;
          line-height: 1;
          text-transform: uppercase;
          letter-spacing: 0.3px;
        }
        .co-section__body {
          padding: 16px 16px 12px;
          background: var(--menu-box-bg); /* cream #faf2e9 */
        }
        .co-wrap :global(.co-field) {
          margin: 0 0 14px;
        }
        .co-wrap :global(.co-label) {
          display: block;
          margin-bottom: 6px;
          padding: 0;
          font-family: var(--font-display);
          font-size: var(--fs-min);
          letter-spacing: 0.03em;
          text-transform: uppercase;
          color: var(--text-brown);
        }
        .co-wrap :global(.co-req) {
          color: #d0021b;
        }
        .co-wrap :global(.co-input) {
          display: block;
          width: 100%;
          height: 44px;
          padding: 0 12px;
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          background: #fff;
          color: #000;
          /* what customers type */
          font-family: var(--font-body);
          font-size: var(--fs-input); /* 19px, set in globals.css :root */
          font-weight: var(--w-input); /* 650 */
        }
        .co-wrap :global(.co-input:focus) {
          outline: 2px solid var(--text-brown);
          outline-offset: 1px;
        }
        /* missing / invalid: red border + thick red bar on the left */
        .co-wrap :global(.co-field.has-error .co-input) {
          border-color: #d0021b;
          box-shadow: inset 5px 0 0 #d0021b;
          padding-left: 16px;
        }
        .co-wrap :global(.co-error) {
          margin-top: 5px;
          font-size: var(--fs-min);
          font-weight: 600;
          color: #d0021b;
        }
        .co-walletHint {
          margin: 10px 0 0;
          padding: 10px 14px;
          border-radius: 8px;
          background: #fff;
          border: 1px solid #e6dccf;
          font-size: var(--fs-base);
          font-weight: var(--w-medium);
          line-height: 1.4;
        }
        .co-walletHint strong {
          font-weight: var(--w-bold);
        }
        .co-remembered {
          margin: 0 0 10px;
          font-size: var(--fs-base);
          font-weight: var(--w-medium);
        }
        .co-remembered__clear {
          padding: 0;
          border: 0;
          background: none;
          font: inherit;
          font-weight: var(--w-bold);
          text-decoration: underline;
          color: inherit;
          cursor: pointer;
        }
        .co-wrap :global(.co-hint) {
          margin: -6px 0 14px;
          font-size: var(--fs-min);
          line-height: 1.35;
          color: var(--text-brown);
        }
        .co-wrap :global(.co-warn) {
          margin: 10px 0 0;
          font-size: var(--fs-min);
          line-height: 1.35;
          color: var(--text-brown); /* same as the notes around it */
        }
        .co-wrap :global(.co-radio.is-off) {
          opacity: 0.45;
        }
        .co-wrap :global(.co-hint--note) {
          margin: 8px 0 0;
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-hint--note strong) {
          color: #000;
        }
        .co-wrap :global(.co-reqnote) {
          margin: 4px 0 0;
          font-size: var(--fs-min);
          color: var(--text-brown);
        }

        /* ----- Payment ----- */
        .co-balance {
          margin-bottom: 14px;
          text-align: right;
          font-family: var(--font-display);
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .co-balance__label {
          color: var(--text-brown);
          font-size: var(--fs-min);
        }
        .co-balance__due {
          color: #000;
          font-size: 1.35rem;
        }
        /* Stripe card form (Pay Now) */
        .co-wrap :global(.co-card) {
          margin-top: 12px;
        }
        .co-wrap :global(.co-card__loading),
        .co-wrap :global(.co-card--missing) {
          padding: 12px;
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          background: #fff;
          font-size: var(--fs-min);
          color: var(--text-brown);
        }
        .co-wrap :global(.co-card__secure) {
          margin: 10px 0 0;
          font-size: var(--fs-min);
          line-height: 1.35;
          color: var(--text-brown);
        }
        .co-pay {
          border: 0;
          min-width: 0;
          padding: 0;
          outline: none;
        }
        .co-pay.has-error {
          padding: 8px 10px 10px 14px;
          border: 1px solid #d0021b;
          border-radius: 0.1875rem;
          box-shadow: inset 5px 0 0 #d0021b;
        }
        .co-wrap :global(.co-items__note) {
          font-style: italic;
          overflow-wrap: anywhere;
        }
        .co-items__orderNote {
          padding: 10px 12px;
          border-top: 1px solid var(--menu-box-border);
          font-size: var(--fs-min);
          color: var(--text-brown);
          overflow-wrap: anywhere;
        }
        .co-items__orderNote strong {
          color: #000;
        }
        /* Pay at Door choice and driver tip */
        .co-sub {
          margin: 10px 0 4px;
          padding: 12px 14px;
          border: 1px solid var(--menu-box-border);
          border-radius: 0.1875rem;
          background: #fff;
        }
        .co-sub.has-error {
          border-color: #d0021b;
          box-shadow: inset 5px 0 0 #d0021b;
        }
        .co-sub__label {
          margin-bottom: 8px;
          font-family: var(--font-display);
          font-size: var(--fs-md);
          text-transform: uppercase;
          color: #000;
        }
        .co-sub__small {
          display: block;
          margin: 8px 0 0;
          font-size: var(--fs-min);
          color: var(--text-brown);
        }
        .co-choices {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .co-choice {
          flex: 1 1 0;
          min-width: 84px;
          padding: 10px 8px;
          border: 2px solid var(--menu-box-border);
          border-radius: 0.375rem;
          background: #fff;
          color: #000;
          font-family: var(--font-display);
          font-size: var(--fs-md);
          line-height: 1.1;
          text-transform: uppercase;
          cursor: pointer;
        }
        .co-choice.is-on {
          border-color: #000;
          background: #000;
          color: #fff;
        }
        .co-choice__sub {
          display: block;
          margin-top: 3px;
          font-family: var(--font-body);
          font-size: var(--fs-min);
          font-weight: var(--w-semibold);
          text-transform: none;
        }
        .co-money {
          display: flex;
          align-items: center;
          gap: 6px;
          max-width: 200px;
          margin-top: 10px;
          font-size: var(--fs-input);
          font-weight: var(--w-input);
        }
        .co-radio {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 8px 0;
          color: var(--text-brown);
          cursor: pointer;
        }
        /* white circle with brown ring; selected = brown with a white dot */
        .co-radio input {
          appearance: none;
          -webkit-appearance: none;
          flex: 0 0 auto;
          width: 20px;
          height: 20px;
          margin: 0;
          border: 2px solid var(--text-brown);
          border-radius: 50%;
          background: #fff;
          cursor: pointer;
        }
        .co-radio input:checked {
          background: radial-gradient(circle, #fff 0 3px, var(--text-brown) 3.5px);
        }
        .co-radio input:focus-visible {
          outline: 2px solid var(--text-brown);
          outline-offset: 2px;
        }

        /* ----- Readable sizes for Red Stone Face (narrower than the old
           Inter, so small text needs to be a step bigger; nothing under 15px) */
        .co-radio {
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-error) {
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-hint) {
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-hint--note) {
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-reqnote) {
          font-size: var(--fs-min);
        }
        .co-wrap :global(.co-req) {
          font-weight: 700;
          font-size: 1.15em;
        }
        /* the asterisk in "*Indicates required field." */
        .co-wrap :global(.co-reqnote .co-req) {
          font-size: 1.7em;
          line-height: 0;
          vertical-align: -0.2em;
          margin-right: 1px;
        }
        .co-wrap :global(.co-card__secure),
        .co-wrap :global(.co-card__loading) {
          font-size: var(--fs-min);
        }
        .co-items__opt {
          font-size: var(--fs-min);
        }
        .co-items__coupon {
          font-size: var(--fs-min);
        }
        .co-minNote {
          margin-bottom: 12px;
          padding: 12px 14px;
          border: 1px solid var(--menu-box-border);
          border-left: 5px solid #e31837;
          border-radius: 0.1875rem;
          background: var(--menu-box-bg);
          font-size: var(--fs-base);
          color: var(--text-brown);
        }
        .co-minNote a {
          color: #000;
          font-weight: var(--w-bold);
          text-decoration: underline;
        }
        .co-minNote strong {
          font-weight: var(--w-bold);
          color: #000;
        }
        .co-minNote__btn {
          padding: 0;
          border: 0;
          background: none;
          font-family: var(--font-display);
          font-size: var(--fs-sm);
          text-transform: uppercase;
          text-decoration: underline;
          text-underline-offset: 3px;
          color: #000;
          cursor: pointer;
        }
        .co-submitError {
          font-size: var(--fs-min);
        }

        .co-submitError {
          margin-bottom: 10px;
          color: #d0021b;
          font-weight: 600;
        }
        .co-wrap :global(.co-place) {
          display: block;
          width: 100%;
        }
        .co-wrap :global(.co-place:disabled) {
          opacity: 0.7;
          cursor: wait;
        }

        @media (max-width: 640px) {
          .co-summary__foot :global(.order-totals) {
            width: 196px;
          }
          .co-summary__foot :global(.order-totals .order-totals__row) {
            font-size: var(--fs-min);
            padding: 7px 10px;
          }
          .co-summary__foot :global(.order-totals .order-totals__row--total) {
            font-size: var(--fs-min);
          }
          .co-summary__total {
            font-size: 1.4rem;
          }
          .co-section__head {
            font-size: 1.15rem;
          }
          .co-summary__panel {
            padding: 0 10px 10px;
          }
          /* two tidy lines ("Change your / order") so it fits beside the totals */
          .co-summary__foot :global(.co-change) {
            max-width: 132px;
            font-size: var(--fs-min);
            line-height: 1.1;
            padding: 0.55rem 0.9rem;
            border-radius: 22px;
          }
        }
        /* very small phones (e.g. iPhone SE): totals first, button below */
        @media (max-width: 360px) {
          .co-summary__foot {
            flex-direction: column;
            align-items: flex-end;
          }
          .co-summary__foot :global(.co-change) {
            align-self: flex-start;
            max-width: none;
          }
        }
      `}</style>
      <SchedulePickerOverlay
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        reason={hoursCheck.badSchedule ? "badTime" : "closed"}
        text={hoursCheck.text}
      />
    </main>
  );
}
