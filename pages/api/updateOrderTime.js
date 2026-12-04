// pages/api/updateOrderTime.js
//
// Kitchen +5 / -5 on an order that's already accepted (staff only). Moves
// its ready/delivery time; the customer's confirmation page updates on its
// own, and if the time has moved EMAIL_IF_MOVED minutes or more from what
// they were last told, they also get an email.
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { Timestamp } from "firebase-admin/firestore";
import { verifyStaff, validOrderId } from "../../utils/staffAuth";
import { TIME_STEP, EMAIL_IF_MOVED } from "../../utils/orderTiming";
import { sendEmail, buildTimeChangeEmail } from "../../utils/orderEmail";

const reject = (res, status, reason) => res.status(status).json({ ok: false, reason });

async function handle(req, res) {
  if (req.method !== "POST") return reject(res, 405, "method_not_allowed");
  const setup = adminSetupProblem();
  if (setup) return reject(res, 500, setup);
  const { idToken, orderId, delta } = req.body || {};
  const staff = await verifyStaff(idToken);
  if (!staff.ok) return reject(res, staff.status, staff.reason);
  if (!validOrderId(orderId)) return reject(res, 400, "bad_order_id");
  const step = Number(delta) > 0 ? TIME_STEP : -TIME_STEP;

  const ref = adminDb.collection("orders").doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return reject(res, 404, "not_found");
  const order = snap.data();
  if (order.cancelled || order.completed) return reject(res, 400, "order_closed");
  if (!order.acceptedAt) return reject(res, 400, "not_accepted");

  const cur = order.pickupTime?.toMillis ? order.pickupTime.toMillis() : Date.now();
  const next = Math.max(cur + step * 60000, Date.now() + TIME_STEP * 60000);
  const patch = { pickupTime: Timestamp.fromMillis(next) };

  let emailed = false;
  const told = Number(order.emailedPickupMs) || cur;
  if (Math.abs(next - told) >= EMAIL_IF_MOVED * 60000 && order.contact?.email) {
    const { subject, html, text } = buildTimeChangeEmail(order, orderId, next);
    const r = await sendEmail({ to: order.contact.email, subject, html, text, idempotencyKey: `time-${orderId}-${next}` });
    if (r.status === "sent") {
      patch.emailedPickupMs = next;
      emailed = true;
    }
  }
  await ref.update(patch);
  return res.status(200).json({ ok: true, readyMs: next, emailed });
}

export default async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (e) {
    console.error("updateOrderTime: unexpected error", e);
    if (!res.headersSent) reject(res, 500, `server_error: ${String(e?.message || e).slice(0, 140)}`);
  }
}
