// components/KitchenCancelOrder.js
//
// "Cancel Order" on a kitchen ticket. Tap it, pick a reason, then confirm.
// pages/api/cancelOrder.js does the rest: refunds a card order in full,
// marks the order cancelled (it leaves the board) and emails the customer.
import { useState } from "react";
import { auth } from "../utils/firebaseConfig";
import { CANCEL_REASONS } from "../utils/cancelReasons";
import { formatMoney } from "./Pricing";
import KitchenSheet from "./KitchenSheet";

// startOpen / onClosed: opened straight away by the Edit | Cancel button
// (components/KitchenEditCancel.js), which then hides it again.
export default function KitchenCancelOrder({ order, startOpen = false, onClosed }) {
  const [open, setOpen] = useState(startOpen);
  const [reason, setReason] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const paidOnline = order.paid && order.paymentMethod === "card";

  const close = () => {
    setOpen(false);
    setReason(null);
    setError(null);
    onClosed?.();
  };

  const confirm = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/cancelOrder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, orderId: order.id, reason }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        setError(
          String(body.reason || "").startsWith("refund_failed")
            ? "The refund didn't go through, so the order was NOT cancelled. Try again, or refund it in Stripe."
            : `Couldn't cancel (${body.reason || `error ${res.status}`}). Check the connection and try again.`
        );
        return;
      }
      // success: the order leaves the board on its own (it's now completed)
    } catch {
      setError("Couldn't cancel. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className="kco-open" onClick={() => setOpen(true)}>
        Cancel Order
        <style jsx>{`
          .kco-open {
            padding: 10px 16px;
            border: 1px solid #e3b4b4;
            border-radius: 999px;
            background: #fff;
            color: #c62828;
            font: inherit;
            font-size: 16px;
            font-weight: 700;
            cursor: pointer;
          }
        `}</style>
      </button>
    );
  }

  // opens as its own pop-up, so it never stretches the card or gets cut off
  return (
    <KitchenSheet title={`Cancel order for ${order.contact?.name || "this customer"}`} onClose={close}>
    <div className="kco">
      <div className="kco-title">Why are you cancelling it?</div>
      <div className="kco-reasons">
        {CANCEL_REASONS.map((r) => (
          <button
            key={r.key}
            type="button"
            className={`kco-reason${reason === r.key ? " is-on" : ""}`}
            onClick={() => setReason(r.key)}
            disabled={busy}
          >
            {r.label}
          </button>
        ))}
      </div>
      <div className="kco-note">
        {order.cardStatus === "held"
          ? "Card only held (not accepted yet): the hold is released, they aren't charged."
          : paidOnline
          ? `Paid online: ${formatMoney(order.totalCents || 0)} will be refunded to their card automatically.`
          : "Not paid yet: nothing to refund."}{" "}
        {order.contact?.email ? "The customer gets an email." : "No email on this order, so call the customer."}
      </div>
      {error && <div className="kco-err">{error}</div>}
      <div className="kco-btns">
        <button type="button" className="kco-no" onClick={close} disabled={busy}>
          Keep Order
        </button>
        <button type="button" className="kco-yes" onClick={confirm} disabled={!reason || busy}>
          {busy ? "Cancelling..." : paidOnline ? "Cancel and Refund" : "Cancel Order"}
        </button>
      </div>
      <style jsx>{`
        .kco {
          font-size: 17px;
        }
        .kco-title {
          margin-bottom: 12px;
          font-weight: 800;
          font-size: 16px;
        }
        .kco-reasons {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }
        .kco-reason {
          padding: 14px 18px;
          border: 1px solid #999;
          border-radius: 6px;
          background: #fff;
          color: #222;
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }
        .kco-reason.is-on {
          border-color: #c62828;
          background: #c62828;
          color: #fff;
        }
        .kco-note {
          margin-top: 14px;
          color: #444;
        }
        .kco-err {
          margin-top: 8px;
          color: #c62828;
          font-weight: 700;
        }
        .kco-btns {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 18px;
        }
        .kco-no,
        .kco-yes {
          padding: 14px 22px;
          border-radius: 6px;
          font: inherit;
          font-weight: 700;
          cursor: pointer;
        }
        .kco-no {
          border: 1px solid #999;
          background: #fff;
          color: #222;
        }
        .kco-yes {
          border: 0;
          background: #c62828;
          color: #fff;
        }
        .kco-yes:disabled,
        .kco-no:disabled,
        .kco-reason:disabled {
          opacity: 0.5;
          cursor: default;
        }
      `}</style>
    </div>
    </KitchenSheet>
  );
}
