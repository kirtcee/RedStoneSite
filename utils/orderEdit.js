// utils/orderEdit.js
//
// Kitchen "Edit" on an order (components/KitchenEditCancel.js): staff can
// lower an item's quantity or take it off. Never add: a card can only ever
// be charged less than the customer agreed to.
// Shared by the kitchen screen (live preview of the new total) and
// pages/api/editOrder.js (the real change), so both get the same numbers.
// Coupons are re-checked with the same pricing as checkout: if taking an
// item off means a deal no longer applies, the rest goes back to normal price.
import { priceCart } from "../components/Pricing";
import { kitchenItemLines } from "../components/KitchenItem";
import { taxOn } from "./orderRules";

const qtyOf = (it) => Math.max(1, Number(it?.qty) || 1);
export const itemTitle = (it) => kitchenItemLines(it).title || "Item";

// newQtys: { [itemId]: quantity to keep } (only items being changed).
// Returns { ok: false, reason } or { ok: true, items, appliedDeals,
// subtotalCents, discountCents, taxCents, totalCents, removed,
// lessCents } where lessCents is how much lower the total is (negative if
// it went up because a deal stopped applying).
export function editOrder(order, newQtys = {}) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const removed = [];
  const kept = [];
  for (const it of items) {
    const was = qtyOf(it);
    const want = newQtys[it.id];
    const now = want == null ? was : Math.floor(Number(want));
    if (!Number.isFinite(now) || now < 0 || now > was) return { ok: false, reason: "bad_quantity" };
    if (now < was) removed.push({ name: itemTitle(it), qty: was - now, gone: now === 0 });
    if (now > 0) kept.push(now === was ? it : { ...it, qty: now });
  }
  if (!removed.length) return { ok: false, reason: "no_change" };
  if (!kept.length) return { ok: false, reason: "nothing_left" }; // that's a cancel

  const service = order.serviceMethod === "Delivery" ? "delivery" : "carryout";
  const deals = (order.appliedDeals || []).map((d) => ({ id: d.id, dealId: d.dealId }));
  const pricing = priceCart(kept, deals, service);
  const fees = order.fees || {};
  const deliveryCents = fees.deliveryCents || 0; // the drive didn't change
  const tipCents = fees.tipCents || 0;
  const taxCents = taxOn(pricing.subtotalCents + deliveryCents);
  const totalCents = pricing.subtotalCents + deliveryCents + taxCents + tipCents;
  return {
    ok: true,
    items: kept.map((it) => ({
      ...it,
      regularCents: pricing.lines[it.id].regularCents,
      lineCents: pricing.lines[it.id].finalCents,
    })),
    appliedDeals: pricing.deals.map((d) => ({
      id: d.id,
      dealId: d.dealId,
      name: d.deal?.name || d.dealId,
      active: d.active,
      savingsCents: d.savingsCents,
    })),
    subtotalCents: pricing.subtotalCents,
    discountCents: pricing.savingsCents,
    taxCents,
    totalCents,
    removed,
    lessCents: (order.totalCents || 0) - totalCents,
  };
}

// "2 x Large Pepperoni" style text for what was taken off
export function removedText(removed = []) {
  return removed.map((r) => `${r.qty} x ${r.name}`).join("\n");
}
