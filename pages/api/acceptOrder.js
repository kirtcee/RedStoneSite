// pages/api/acceptOrder.js
//
// Kitchen "Accept" (staff only). Sets the order's confirmed ready/delivery
// time (utils/orderTiming.js: the site's wait time plus the kitchen's
// +5 / -5 taps), takes the money held on a card order, then emails the
// customer their confirmation + receipt. The customer's confirmation page
// switches from "waiting for the store" to "confirmed" on its own.
// Safe to repeat: a second Accept changes nothing.
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { verifyStaff, validOrderId } from "../../utils/staffAuth";
import { getWaitTimes } from "../../utils/waitTimesServer";
import { acceptReadyMs, cleanAdjust } from "../../utils/orderTiming";
import { captureCardOrder } from "../../utils/stripeServer";
import { emailOrderAndRecord } from "../../utils/orderEmail";
import { autoPrintOnAccept } from "../../utils/printerServer";

const reject = (res, status, reason) => res.status(status).json({ ok: false, reason });

async function handle(req, res) {
  if (req.method !== "POST") return reject(res, 405, "method_not_allowed");
  const setup = adminSetupProblem();
  if (setup) return reject(res, 500, setup);
  const { idToken, orderId, adjust } = req.body || {};
  const staff = await verifyStaff(idToken);
  if (!staff.ok) return reject(res, staff.status, staff.reason);
  if (!validOrderId(orderId)) return reject(res, 400, "bad_order_id");

  const ref = adminDb.collection("orders").doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return reject(res, 404, "not_found");
  const order = snap.data();
  if (order.cancelled) return reject(res, 400, "order_cancelled");
  if (order.acceptedAt) return res.status(200).json({ ok: true, already: true });

  // take the money held on the card first; if that fails, don't accept
  const cap = await captureCardOrder(order);
  if (!cap.ok) return reject(res, 402, cap.reason);

  const readyMs = acceptReadyMs(order, await getWaitTimes(), cleanAdjust(adjust));
  const patch = {
    acceptedAt: FieldValue.serverTimestamp(),
    pickupTime: Timestamp.fromMillis(readyMs),
    emailedPickupMs: readyMs, // the time the customer was told (for "time changed" emails)
    confirmedPickupMs: readyMs, // first confirmed time (confirmation page shows "updated" if it moves)
    ...(order.cardStatus === "held" ? { cardStatus: "captured" } : {}),
  };
  await ref.update(patch);

  // confirmation + receipt email with the confirmed time (never blocks Accept)
  const fresh = { ...order, ...patch, pickupTime: Timestamp.fromMillis(readyMs) };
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
    if (!res.headersSent) reject(res, 500, `server_error: ${String(e?.message || e).slice(0, 140)}`);
  }
}
