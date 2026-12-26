// utils/stripeServer.js
//
// SERVER-ONLY. Never import from a component or page — it uses the Stripe
// secret key (STRIPE_SECRET_KEY, set in Vercel and .env.local).
//
// How a card order works:
//   1. pages/api/createPayment.js prices the order (utils/orderBuilder.js),
//      saves it in /pendingOrders (NOT /orders, so the kitchen never sees an
//      unpaid order) and creates a Stripe PaymentIntent for that exact total.
//   2. The browser collects the card with Stripe's Payment Element and
//      confirms the payment directly with Stripe.
//   3. finalizeCardOrder() below checks with Stripe that the payment really
//      succeeded for the full amount, then copies the order into /orders
//      (same document id) with paid: true — that's when it reaches the
//      kitchen. It's called by the browser right after paying
//      (pages/api/finalizePayment.js) AND by Stripe's webhook
//      (pages/api/stripeWebhook.js), whichever comes first; running it twice
//      is harmless.
import { sendPurchaseConversion } from "./adConversions";
import { adminDb } from "./firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { pickupTimeFor } from "./orderBuilder";
import { getWaitTimes } from "./waitTimesServer";
import { clampWait, waitKey } from "./waitTimes";
import { customerHistory } from "./customerHistory";

// The Stripe library is loaded on first use (not at import), so if it ever
// fails to load the route can say so instead of crashing with a bare 500.
let stripeClient = null;
export async function getStripe() {
  const key = String(process.env.STRIPE_SECRET_KEY || "").replace(/^[\s"']+|[\s"']+$/g, "");
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set (Vercel env vars / .env.local).");
  if (!stripeClient) {
    const { default: Stripe } = await import("stripe");
    // Don't wait 80 s (the default) on a slow Stripe: the kitchen's Accept
    // would give up first and look like a declined card. Retries are safe:
    // the capture call uses an idempotency key, so money is taken once.
    stripeClient = new Stripe(key, { timeout: 12000, maxNetworkRetries: 2 });
  }
  return stripeClient;
}

// Returns { ok: true, status } where status is "paid" | "processing" |
// "unpaid" | "not_found".
export async function finalizeCardOrder(orderId) {
  if (!orderId || typeof orderId !== "string" || orderId.length > 64) return { ok: false, status: "not_found" };

  const pendingRef = adminDb.collection("pendingOrders").doc(orderId);
  const orderRef = adminDb.collection("orders").doc(orderId);

  const pendingSnap = await pendingRef.get();
  if (!pendingSnap.exists) return { ok: false, status: "not_found" };
  const pending = pendingSnap.data();
  if (!pending.paymentIntentId) return { ok: true, status: "unpaid" };

  // Ask Stripe — never trust the browser's word that it paid.
  // (latest_charge included so the receipt email can say which card paid)
  const intent = await (await getStripe()).paymentIntents.retrieve(pending.paymentIntentId, {
    expand: ["latest_charge"],
  });
  if (intent.status === "processing") return { ok: true, status: "processing" };
  // "requires_capture": the bank approved and is holding the money; it's
  // taken when the kitchen accepts (captureCardOrder below).
  const held = intent.status === "requires_capture";
  if (intent.status !== "succeeded" && !held) return { ok: true, status: "unpaid" };
  const amount = held ? intent.amount_capturable : intent.amount_received;
  if (amount < pending.order.totalCents || intent.currency !== "cad") {
    console.error("finalizeCardOrder: amount mismatch", orderId, amount, pending.order.totalCents);
    return { ok: true, status: "unpaid" };
  }
  const cardInfo = intent.latest_charge?.payment_method_details?.card;

  const waitTimes = await getWaitTimes();
  const customer = await customerHistory(pending.order?.contact?.phone, pending.order?.deliveryAddress, orderId);

  // Create the real order exactly once, even if the browser and the
  // webhook both get here at the same moment.
  let created = null; // the order, if this call is the one that created it
  await adminDb.runTransaction(async (tx) => {
    created = null; // (a transaction can be retried)
    const existing = await tx.get(orderRef);
    if (existing.exists) return;
    const order = pending.order;
    created = {
      ...order,
      paid: true,
      paymentMethod: "card",
    };
    tx.set(orderRef, {
      ...order,
      ...(customer ? { customer } : {}),
      paid: true,
      paymentMethod: "card",
      paymentIntentId: intent.id,
      cardStatus: held ? "held" : "captured",
      card: cardInfo ? { brand: cardInfo.brand, last4: cardInfo.last4 } : null,
      // "Now" orders count from when they were paid, not when checkout began.
      pickupTime: pickupTimeFor(
        order.orderTiming,
        order.schedule,
        clampWait(order.serviceMethod, waitTimes[waitKey(order.serviceMethod)])
      ),
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(pendingRef, { status: "paid", paidAt: FieldValue.serverTimestamp() });
  });

  // Tell Meta about the order, once (only the call that created it)
  if (created) await sendPurchaseConversion({ orderId, order: created, client: pending.client || {} });
  // The confirmation email is sent when the kitchen accepts (pages/api/acceptOrder.js).
  return { ok: true, status: "paid" };
}

// Takes the money held on a card order (called when the kitchen accepts it).
// Returns { ok: true } or { ok: false, reason }. Safe to call twice.
export async function captureCardOrder(order) {
  if (order?.paymentMethod !== "card" || order?.cardStatus !== "held") return { ok: true };
  try {
    const stripe = await getStripe();
    const intent = await stripe.paymentIntents.retrieve(order.paymentIntentId);
    if (intent.status === "succeeded") return { ok: true };
    if (intent.status !== "requires_capture") return { ok: false, reason: `card_${intent.status}` };
    // the kitchen may have taken items off (pages/api/editOrder.js): take only
    // the order's current total, and the rest of the hold is released
    const want = Number(order.totalCents) || 0;
    const partial = want > 0 && want < intent.amount_capturable;
    await stripe.paymentIntents.capture(
      order.paymentIntentId,
      partial ? { amount_to_capture: want } : {},
      { idempotencyKey: `capture-${order.paymentIntentId}${partial ? `-${want}` : ""}` }
    );
    return { ok: true };
  } catch (e) {
    console.error("captureCardOrder failed", e?.code, e?.message);
    // A test copy of the site (Vercel preview link, test Stripe keys) can't
    // see live payments: say so, so the kitchen fixes the address.
    const testKeys = String(process.env.STRIPE_SECRET_KEY || "").trim().startsWith("sk_test");
    if (testKeys && e?.code === "resource_missing") return { ok: false, reason: "test_site" };
    return { ok: false, reason: `capture_failed: ${String(e?.code || e?.message || "error").slice(0, 80)}` };
  }
}
