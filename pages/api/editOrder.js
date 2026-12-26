// pages/api/editOrder.js
//
// Kitchen "Edit" (components/KitchenEditCancel.js). Staff only. Lowers item
// quantities or takes items off (utils/orderEdit.js re-prices the order,
// coupons included), then:
//   card held, not accepted yet  the order's total drops; Accept later takes
//                                only the new total (stripeServer.js)
//   card already charged         the difference is refunded through Stripe
//   pays in store / at the door  the new total is what they pay
// A ticket that already printed is printed again marked UPDATED ORDER, and
// the customer gets an email with what changed.
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { verifyStaff, validOrderId } from "../../utils/staffAuth";
import { getStripe } from "../../utils/stripeServer";
import { sendEmail } from "../../utils/orderEmail";
import { printEditedOrder } from "../../utils/printerServer";
import { editOrder } from "../../utils/orderEdit";
import { formatMoney } from "../../components/Pricing";
import { orderRef } from "../../utils/orderText";
import { STORE_PHONE } from "../../utils/orderRules";

const reject = (res, status, reason) => res.status(status).json({ ok: false, reason });
const ACCEPT_LOCK_MS = 60000; // same as acceptOrder.js

function editEmail(order, id, edit, { refundCents, held }) {
  const ref = orderRef(id);
  const first = order.contact?.firstName || "";
  const subject = `Your Red Stone Pizza order #${ref} was updated`;
  const lead = `Hi${first ? ` ${first}` : ""}, we've updated order #${ref}.`;
  const takenOff = edit.removed.map((r) => `${r.qty} x ${r.name}`);
  const total = formatMoney(edit.totalCents);
  const inPerson = !order.paid && order.cardStatus !== "held";
  const money = refundCents
    ? `We've refunded ${formatMoney(refundCents)} to the card you paid with. It usually shows up within 5 to 10 business days, depending on your bank.`
    : held
    ? `Your card will only be charged the new total. The rest of the amount held on your card is released.`
    : inPerson
    ? `Please pay the new total ${order.serviceMethod === "Delivery" ? "at the door" : "when you pick up"}.`
    : "";
  const help = `Questions? Call us at ${STORE_PHONE} and mention order #${ref}.`;
  const p = (t, extra = "") => `<p style="margin:0 0 14px;${extra}">${t}</p>`;
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:1.55;color:#1a1a1a;max-width:560px;">
  ${p("Order updated", "font-size:22px;font-weight:600;")}
  ${p(lead)}
  ${p(`<strong>Taken off:</strong><br>${takenOff.map(esc).join("<br>")}`)}
  ${p(`<strong>New total: ${total}</strong> (tax included)`)}
  ${money ? p(money) : ""}
  ${p(help, "color:#6b6b6b;font-size:15px;")}
</div>`;
  const text = ["Order updated", "", lead, "", "Taken off:", ...takenOff, "", `New total: ${total} (tax included)`, money, "", help]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  return { subject, html, text };
}

async function handle(req, res) {
  if (req.method !== "POST") return reject(res, 405, "method_not_allowed");
  const setup = adminSetupProblem();
  if (setup) return reject(res, 500, setup);
  const { idToken, orderId, quantities } = req.body || {};
  const staff = await verifyStaff(idToken);
  if (!staff.ok) return reject(res, staff.status, staff.reason);
  if (!validOrderId(orderId)) return reject(res, 400, "bad_order_id");
  if (!quantities || typeof quantities !== "object") return reject(res, 400, "bad_quantity");

  const ref = adminDb.collection("orders").doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) return reject(res, 404, "not_found");
  const order = snap.data();
  if (order.cancelled) return reject(res, 400, "order_cancelled");
  if (order.completed) return reject(res, 400, "order_completed");
  if (!order.acceptedAt && Date.now() - (Number(order.acceptLockMs) || 0) < ACCEPT_LOCK_MS) {
    return reject(res, 409, "being_accepted"); // wait for Accept to finish
  }

  const edit = editOrder(order, quantities);
  if (!edit.ok) return reject(res, 400, edit.reason);

  const held = order.cardStatus === "held";
  const charged = order.paid && order.paymentMethod === "card" && !held && !!order.paymentIntentId;
  // a card was agreed for the old total: never ask for more
  if ((held || charged) && edit.lessCents < 0) return reject(res, 400, "total_went_up");

  // card already charged: refund the difference
  const editNo = (Array.isArray(order.edits) ? order.edits.length : 0) + 1;
  let refund = null;
  if (charged && edit.lessCents > 0) {
    try {
      const stripe = await getStripe();
      refund = await stripe.refunds.create(
        { payment_intent: order.paymentIntentId, amount: edit.lessCents, reason: "requested_by_customer", metadata: { orderId, edit: String(editNo) } },
        { idempotencyKey: `edit-${orderId}-${editNo}-${edit.totalCents}` }
      );
    } catch (e) {
      console.error("editOrder: refund failed", orderId, e?.message);
      return reject(res, 502, `refund_failed: ${String(e?.message || e).slice(0, 120)}`);
    }
  }

  // save it (only if nobody changed the order in the meantime)
  const record = {
    at: Timestamp.now(),
    removed: edit.removed,
    oldTotalCents: order.totalCents || 0,
    newTotalCents: edit.totalCents,
    ...(refund ? { refundId: refund.id, refundCents: refund.amount } : {}),
  };
  const saved = await adminDb.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists || d.data().totalCents !== order.totalCents || d.data().cancelled) return false;
    tx.update(ref, {
      items: edit.items,
      appliedDeals: edit.appliedDeals,
      subtotalCents: edit.subtotalCents,
      discountCents: edit.discountCents,
      "fees.taxCents": edit.taxCents,
      totalCents: edit.totalCents,
      editedAt: FieldValue.serverTimestamp(),
      edits: FieldValue.arrayUnion(record),
      ...(refund ? { refundedCents: FieldValue.increment(refund.amount) } : {}),
    });
    return true;
  });
  if (!saved) {
    if (refund) console.error("editOrder: refunded but the order changed meanwhile", orderId, refund.id);
    return reject(res, 409, refund ? "changed_after_refund" : "order_changed");
  }

  const fresh = { ...order, items: edit.items, subtotalCents: edit.subtotalCents, discountCents: edit.discountCents, totalCents: edit.totalCents, fees: { ...(order.fees || {}), taxCents: edit.taxCents } };
  // the ticket already printed when it was accepted: print the new one
  if (order.acceptedAt) await printEditedOrder(fresh, orderId);
  let email = "no_email";
  if (order.contact?.email) {
    const { subject, html, text } = editEmail(order, orderId, edit, { refundCents: refund?.amount || 0, held });
    email = (await sendEmail({ to: order.contact.email, subject, html, text, idempotencyKey: `edit-${orderId}-${editNo}` })).status;
  }
  return res.status(200).json({ ok: true, totalCents: edit.totalCents, refundCents: refund?.amount || 0, email });
}

export default async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (e) {
    console.error("editOrder: unexpected error", e);
    if (!res.headersSent) reject(res, 500, `server_error: ${String(e?.message || e).slice(0, 140)}`);
  }
}
