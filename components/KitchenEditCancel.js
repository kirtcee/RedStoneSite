// components/KitchenEditCancel.js
//
// One joined "Edit | Cancel" button on a kitchen ticket.
//   Edit:   lower quantities or take items off (when a customer calls to
//           change their order). Shows the new total and what happens to the
//           money before saving; pages/api/editOrder.js does the change.
//   Cancel: the cancel pop-up (components/KitchenCancelOrder.js).
import { useMemo, useState } from "react";
import { auth } from "../utils/firebaseConfig";
import { editOrder, itemTitle } from "../utils/orderEdit";
import { formatMoney } from "./Pricing";
import { getNameAndSubtitle } from "../utils/orderText";
import KitchenSheet from "./KitchenSheet";
import KitchenCancelOrder from "./KitchenCancelOrder";

const ERRORS = {
  refund_failed: "The refund didn't go through, so nothing was changed. Try again, or refund it in Stripe.",
  total_went_up:
    "Taking that off makes a deal stop working, so the total would go UP. A card can't be charged more. Change something else, or cancel the order and have them order again.",
  being_accepted: "This order is being accepted right now. Wait a few seconds and try again.",
  order_changed: "The order changed on another screen. Close this and try again.",
  changed_after_refund: "The refund went through but the order changed on another screen. Check the order in Stripe and call if needed.",
  order_completed: "This order is already completed.",
  order_cancelled: "This order was cancelled.",
  nothing_left: "That takes everything off. Use Cancel instead.",
};

// toppings and so on, so two pizzas with the same name can be told apart
const detail = (it) => {
  try {
    return String(getNameAndSubtitle(it)?.subtitle || "").replace(/\s*\n\s*/g, ", ").slice(0, 140);
  } catch {
    return "";
  }
};

function EditSheet({ order, onClose }) {
  const items = order.items || [];
  const [qtys, setQtys] = useState({}); // id -> quantity to keep (changed ones only)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const qtyNow = (it) => qtys[it.id] ?? Math.max(1, Number(it.qty) || 1);
  const setQty = (it, n) => {
    const was = Math.max(1, Number(it.qty) || 1);
    setError(null);
    setQtys(({ [it.id]: _, ...rest }) => (n === was ? rest : { ...rest, [it.id]: Math.max(0, Math.min(was, n)) }));
  };
  const preview = useMemo(() => (Object.keys(qtys).length ? editOrder(order, qtys) : null), [order, qtys]);

  const held = order.cardStatus === "held";
  const charged = order.paid && order.paymentMethod === "card" && !held;
  const card = held || charged;
  const wentUp = preview?.ok && preview.lessCents < 0;

  let moneyNote = null;
  if (preview?.ok) {
    if (card && wentUp) moneyNote = ERRORS.total_went_up;
    else if (charged) moneyNote = preview.lessCents > 0 ? `Paid online: ${formatMoney(preview.lessCents)} goes back to their card.` : "Paid online: the total doesn't change.";
    else if (held) moneyNote = `Card held: when you accept, they're only charged ${formatMoney(preview.totalCents)}.`;
    else moneyNote = `Pays ${order.serviceMethod === "Delivery" ? "at the door" : "in store"}: the new total is ${formatMoney(preview.totalCents)}.`;
  }

  const save = async () => {
    if (!preview?.ok || busy || (card && wentUp)) return;
    setBusy(true);
    setError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/editOrder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, orderId: order.id, quantities: qtys }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        const key = String(body.reason || "").split(":")[0];
        setError(ERRORS[key] || `Couldn't save (${body.reason || `error ${res.status}`}). Check the connection and try again.`);
        return;
      }
      onClose(); // the order updates on every screen by itself
    } catch {
      setError("Couldn't save. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KitchenSheet title={`Edit order for ${order.contact?.name || "this customer"}`} onClose={onClose}>
      <div className="ke">
        <div className="ke-hint">Take items off or lower how many. To add something, they need to place a new order.</div>
        <div className="ke-list">
          {items.map((it) => {
            const was = Math.max(1, Number(it.qty) || 1);
            const n = qtyNow(it);
            return (
              <div key={it.id} className={`ke-row${n === 0 ? " is-gone" : n < was ? " is-less" : ""}`}>
                <div className="ke-name">
                  <span className="ke-title">{itemTitle(it)}</span>
                  {detail(it) && <span className="ke-detail">{detail(it)}</span>}
                  {n < was && <span className="ke-was">{n === 0 ? "Taken off" : `was ${was}`}</span>}
                </div>
                <div className="ke-qty">
                  <button type="button" onClick={() => setQty(it, n - 1)} disabled={busy || n === 0} aria-label="One less">
                    -
                  </button>
                  <span>{n}</span>
                  <button type="button" onClick={() => setQty(it, n + 1)} disabled={busy || n >= was} aria-label="One more">
                    +
                  </button>
                </div>
                <button type="button" className="ke-remove" onClick={() => setQty(it, n === 0 ? was : 0)} disabled={busy}>
                  {n === 0 ? "Put back" : "Remove"}
                </button>
              </div>
            );
          })}
        </div>

        <div className="ke-totals">
          <div>
            <span>Order total</span>
            <span>
              {preview?.ok && preview.totalCents !== order.totalCents ? (
                <>
                  <s>{formatMoney(order.totalCents || 0)}</s> {formatMoney(preview.totalCents)}
                </>
              ) : (
                formatMoney(order.totalCents || 0)
              )}
            </span>
          </div>
        </div>
        {preview && !preview.ok && preview.reason === "nothing_left" && <div className="ke-err">{ERRORS.nothing_left}</div>}
        {moneyNote && <div className={`ke-note${card && wentUp ? " ke-note--bad" : ""}`}>{moneyNote}</div>}
        {preview?.ok && (
          <div className="ke-note">
            {order.acceptedAt ? "A new ticket prints marked UPDATED ORDER. " : ""}
            {order.contact?.email ? "The customer gets an email with the change." : "No email on this order, so tell the customer the new total."}
          </div>
        )}
        {error && <div className="ke-err">{error}</div>}

        <div className="ke-btns">
          <button type="button" className="ke-no" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button type="button" className="ke-yes" onClick={save} disabled={!preview?.ok || busy || (card && wentUp)}>
            {busy ? "Saving..." : charged && preview?.lessCents > 0 ? `Save and Refund ${formatMoney(preview.lessCents)}` : "Save Changes"}
          </button>
        </div>
      </div>
      <style jsx>{`
        .ke {
          font-size: 17px;
        }
        .ke-hint {
          margin-bottom: 12px;
          color: #555;
        }
        .ke-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .ke-row {
          display: grid;
          grid-template-columns: 1fr auto auto;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          border: 1px solid #ddd;
          border-radius: 6px;
          background: #fff;
        }
        .ke-row.is-less {
          border-color: #e0a800;
          background: #fff8e1;
        }
        .ke-row.is-gone {
          border-color: #e3b4b4;
          background: #fdecea;
        }
        .ke-row.is-gone .ke-title,
        .ke-row.is-gone .ke-detail {
          text-decoration: line-through;
          color: #888;
        }
        .ke-detail {
          display: block;
          font-weight: 400;
          font-size: 16px;
          color: #555;
        }
        .ke-name {
          font-weight: 700;
        }
        .ke-was {
          display: block;
          font-weight: 600;
          font-size: 16px;
          color: #b26a00;
          text-decoration: none;
        }
        .ke-row.is-gone .ke-was {
          color: #c62828;
        }
        .ke-qty {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .ke-qty span {
          min-width: 28px;
          text-align: center;
          font-weight: 800;
        }
        .ke-qty button,
        .ke-remove {
          min-width: 44px;
          height: 44px;
          border: 1px solid #999;
          border-radius: 6px;
          background: #fff;
          color: #222;
          font: inherit;
          font-weight: 800;
          cursor: pointer;
        }
        .ke-remove {
          padding: 0 14px;
          color: #c62828;
          border-color: #e3b4b4;
        }
        .ke-totals {
          margin-top: 14px;
          padding-top: 10px;
          border-top: 1px solid #ddd;
          font-weight: 800;
        }
        .ke-totals div {
          display: flex;
          justify-content: space-between;
        }
        .ke-totals s {
          color: #888;
          font-weight: 600;
        }
        .ke-note {
          margin-top: 10px;
          color: #444;
        }
        .ke-note--bad,
        .ke-err {
          margin-top: 10px;
          color: #c62828;
          font-weight: 700;
        }
        .ke-btns {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 18px;
        }
        .ke-no,
        .ke-yes {
          padding: 14px 22px;
          border-radius: 6px;
          font: inherit;
          font-weight: 700;
          cursor: pointer;
        }
        .ke-no {
          border: 1px solid #999;
          background: #fff;
          color: #222;
        }
        .ke-yes {
          border: 0;
          background: #1b5e20;
          color: #fff;
        }
        button:disabled {
          opacity: 0.45;
          cursor: default;
        }
      `}</style>
    </KitchenSheet>
  );
}

export default function KitchenEditCancel({ order }) {
  const [mode, setMode] = useState(null); // "edit" | "cancel" | null
  const canEdit = !order.completed && !order.cancelled;
  return (
    <>
      <span className="kec">
        {canEdit && (
          <button type="button" className="kec-btn kec-btn--edit" onClick={() => setMode("edit")}>
            Edit
          </button>
        )}
        <button type="button" className="kec-btn kec-btn--cancel" onClick={() => setMode("cancel")}>
          Cancel
        </button>
      </span>
      {mode === "edit" && <EditSheet order={order} onClose={() => setMode(null)} />}
      {mode === "cancel" && <KitchenCancelOrder order={order} startOpen onClosed={() => setMode(null)} />}
      <style jsx>{`
        .kec {
          display: inline-flex;
          border: 1px solid #bdbdbd;
          border-radius: 999px;
          overflow: hidden;
          background: #fff;
        }
        .kec-btn {
          padding: 10px 16px;
          border: 0;
          background: transparent;
          font: inherit;
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        }
        .kec-btn--edit {
          color: #1a1a1a;
          border-right: 1px solid #bdbdbd;
        }
        .kec-btn--cancel {
          color: #c62828;
        }
        .kec-btn:active {
          background: #f2f2f2;
        }
      `}</style>
    </>
  );
}
