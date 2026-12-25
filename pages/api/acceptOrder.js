// pages/api/acceptOrder.js
//
// Kitchen "Accept" (staff only). Sets the order's confirmed ready/delivery
// time (utils/orderTiming.js: the site's wait time plus the kitchen's
// +5 / -5 taps), takes the money held on a card order, then emails the
// customer their confirmation + receipt. The customer's confirmation page
// switches from "waiting for the store" to "confirmed" on its own.
// Safe to repeat: a second Accept changes nothing. Accept claims the order
// in a transaction first (acceptLockMs), so two taps at once, or two
// tablets, can't both take the money, print a ticket and send the email.
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { verifyStaff, validOrderId } from "../../utils/staffAuth";
import { getWaitTimes } from "../../utils/waitTimesServer";
import { acceptReadyMs, cleanAdjust } from "../../utils/orderTiming";
import { captureCardOrder } from "../../utils/stripeServer";
import { emailOrderAndRecord } from "../../utils/orderEmail";
import { autoPrintOnAccept } from "../../utils/printerServer";

const reject = (res, status, reason) => res.status(status).json({ ok: false, reason });

// How long one Accept keeps the order to itself. Longer than the slowest
// card capture (Stripe: 12 s timeout, 2 retries), so a slow one isn't
// overtaken; a crashed one frees the order after this.
const ACCEPT_LOCK_MS = 60000;

// Saved on the order so the kitchen shows it as a note (and so the reason
// can be looked up later). Never throws.
async function noteAcceptError(ref, reason) {
  try {
    await ref.update({
      acceptingAt: FieldValue.delete(),
      acceptLockMs: FieldValue.delete(), // "Try Accept again" can go straight away
      acceptError: { reason: String(reason || "error").slice(0, 120), at: Timestamp.now() },
    });
  } catch {}
}

async function handle(req, res) {
  if (req.method !== "POST") return reject(res, 405, "method_not_allowed");
  const setup = adminSetupProblem();
  if (setup) return reject(res, 500, setup);
  const { idToken, orderId, adjust } = req.body || {};
  const staff = await verifyStaff(idToken);
  if (!staff.ok) return reject(res, staff.status, staff.reason);
  if (!validOrderId(orderId)) return reject(res, 400, "bad_order_id");

  const ref = adminDb.collection("orders").doc(orderId);
  // Claim the order (all in one go, so only one Accept gets past here).
  // The shared "being accepted" mark also stops the ringing on every tablet
  // and clears any earlier problem note.
  const claim = await adminDb.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists) return { status: "not_found" };
    const o = d.data();
    if (o.cancelled) return { status: "cancelled" };
    if (o.acceptedAt) return { status: "already" };
    if (Date.now() - (Number(o.acceptLockMs) || 0) < ACCEPT_LOCK_MS) return { status: "in_progress" };
    tx.update(ref, { acceptingAt: FieldValue.serverTimestamp(), acceptLockMs: Date.now(), acceptError: FieldValue.delete() });
    return { status: "go", order: o };
  });
  if (claim.status === "not_found") return reject(res, 404, "not_found");
  if (claim.status === "cancelled") return reject(res, 400, "order_cancelled");
  // accepted already, or another Accept is busy with it: nothing more to do
  // here (the kitchen screen updates when that one finishes)
  if (claim.status !== "go") return res.status(200).json({ ok: true, already: true, inProgress: claim.status === "in_progress" });
  const { acceptLockMs: _lock, ...order } = claim.order;

  // take the money held on the card first; if that fails, don't accept
  const cap = await captureCardOrder(order);
  if (!cap.ok) {
    await noteAcceptError(ref, cap.reason);
    return reject(res, 402, cap.reason);
  }

  const readyMs = acceptReadyMs(order, await getWaitTimes(), cleanAdjust(adjust));
  const patch = {
    acceptedAt: FieldValue.serverTimestamp(),
    pickupTime: Timestamp.fromMillis(readyMs),
    emailedPickupMs: readyMs, // the time the customer was told (for "time changed" emails)
    confirmedPickupMs: readyMs, // first confirmed time (confirmation page shows "updated" if it moves)
    ...(order.cardStatus === "held" ? { cardStatus: "captured" } : {}),
    acceptingAt: FieldValue.delete(),
    acceptError: FieldValue.delete(),
    acceptLockMs: FieldValue.delete(),
  };
  await ref.update(patch);

  // confirmation + receipt email with the confirmed time (never blocks Accept)
  const { acceptingAt: _a, acceptError: _e, acceptLockMs: _l, ...kept } = { ...order, ...patch }; // (no delete markers)
  const fresh = { ...kept, pickupTime: Timestamp.fromMillis(readyMs) };
  // kitchen ticket on the Star printer (kitchen Settings > Printer), then the email
  await autoPrintOnAccept(fresh, orderId);
  await emailOrderAndRecord(ref, fresh, orderId, FieldValue);
  return res.status(200).json({ ok: true, readyMs });
}

export default async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (e) {
    console.error("acceptOrder: unexpected error", e);
    const reason = `server_error: ${String(e?.message || e).slice(0, 140)}`;
    const id = req.body?.orderId;
    if (adminDb && validOrderId(id)) await noteAcceptError(adminDb.collection("orders").doc(id), reason);
    if (!res.headersSent) reject(res, 500, reason);
  }
}
