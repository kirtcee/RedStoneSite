// components/KitchenOrderCard.js
//
// One order on the kitchen board, in the tablet layout: a coloured header
// (status, customer, ready time with -5 / +5), then the facts (carryout or
// delivery, time, items, phone, address), the items with prices, the total,
// and one big action button at the bottom:
//   Accept order -> Mark ready -> Mark picked up (or Out for delivery).
//   green  = New (not accepted yet)
//   blue   = In progress
//   red    = Late
//   burgundy = Ready, waiting for the customer or driver
//   purple = Scheduled for later (accepted)
import { formatMoney } from "./Pricing";
import { kitchenItemLines } from "./KitchenItem";
import KitchenEditCancel from "./KitchenEditCancel";
import { removedText } from "../utils/orderEdit";
import { paymentLineFor, deliveryCheckText, savingsToShow } from "../utils/orderRules";
import { TIME_STEP, acceptReadyMs, clockFor } from "../utils/orderTiming";
import { clockText, addressText, addressDetailLines, customerBadges } from "../utils/orderText";

// 45 -> "45m", 75 -> "1h 15m", 1500 -> "1d 1h"
export function shortMinutes(total) {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m}m`;
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const r = m % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  return r ? `${h}h ${r}m` : `${h}h`;
}

const PATHS = {
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  bag: "M6 8h12l-1 12H7L6 8zm3 0V6a3 3 0 0 1 6 0v2",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  card: "M3 7h18v10H3zM3 10h18",
  timer: "M10 3h4M12 3v3M19 13a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM12 13V10",
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

function payText(order) {
  if (order.cardStatus === "held") return "Card held, charged on Accept";
  if (order.paid) return "Paid online";
  if (order.serviceMethod === "Delivery") {
    const m = order.doorPayment?.method;
    return m === "cash" ? "Pay at door: CASH" : m === "card" ? "Pay at door: CARD" : "Pay at door";
  }
  return "Pay at store";
}

// Pays in store or at the door: staff key the subtotal into the POS.
export const paysInPerson = (order) => !order.paid && order.cardStatus !== "held";

// The receipt's price lines (deal savings, subtotal, delivery fee, tax, tip,
// total). The subtotal is highlighted when it's the number for the POS.
export function KitchenPrices({ order, className = "kp" }) {
  const fees = order.fees || {};
  const money = (c) => (c != null ? formatMoney(c) : "N/A");
  const pos = paysInPerson(order);
  // pay at the door: the POS number is the food plus the delivery fee
  const posWithFee = pos && fees.deliveryCents > 0 && order.subtotalCents != null;
  return (
    <div className={className}>
      {savingsToShow(order) > 0 && (
        <div className="kp-row">
          <span>Deal savings</span>
          <span>-{money(savingsToShow(order))}</span>
        </div>
      )}
      {order.subtotalCents != null && (
        <div className={`kp-row${pos && !posWithFee ? " kp-row--pos" : ""}`}>
          <span>{pos && !posWithFee ? "Subtotal (enter on POS)" : "Subtotal"}</span>
          <span>{money(order.subtotalCents)}</span>
        </div>
      )}
      {fees.deliveryCents > 0 && (
        <div className="kp-row">
          <span>Delivery fee</span>
          <span>{money(fees.deliveryCents)}</span>
        </div>
      )}
      {posWithFee && (
        <div className="kp-row kp-row--pos">
          <span>Subtotal + delivery (enter on POS)</span>
          <span>{money(order.subtotalCents + fees.deliveryCents)}</span>
        </div>
      )}
      {fees.taxCents != null && (
        <div className="kp-row">
          <span>Tax</span>
          <span>{money(fees.taxCents)}</span>
        </div>
      )}
      {fees.tipCents > 0 && (
        <div className="kp-row">
          <span>Tip</span>
          <span>{money(fees.tipCents)}</span>
        </div>
      )}
      <div className="kp-row kp-row--total">
        <span>Total</span>
        <span>{money(order.totalCents)}</span>
      </div>
      <style jsx>{`
        .kp-row {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 3px 0;
          font-size: 17px;
          font-weight: 600;
          color: #444;
        }
        .kp-row--pos {
          margin: 4px -10px;
          padding: 8px 10px;
          border-radius: 10px;
          background: #fff3c4;
          border: 2px solid #e0b000;
          color: #000;
          font-size: 21px;
          font-weight: 800;
        }
        .kp-row--total {
          margin-top: 4px;
          padding-top: 8px;
          border-top: 1px solid #e3e3e3;
          font-size: 20px;
          font-weight: 800;
          color: #000;
        }
      `}</style>
    </div>
  );
}

function Detail({ lines }) {
  return lines.map((l, i) => (
    <div key={i} className={`kc-detail${l.alert ? " kc-detail--alert" : ""}`}>
      {l.label && <span className="kc-detail__label">{l.label}: </span>}
      {l.text}
    </div>
  ));
}

// Everything the card and the full-screen view show about an order's state
// and time, worked out once.
export function orderView(order, { now, dueMs, isLater, waitTimes, adjust }) {
  const accepted = !!order.acceptedAt;
  const isDelivery = order.serviceMethod === "Delivery";
  const targetMs = accepted ? dueMs : acceptReadyMs(order, waitTimes, adjust || 0, now);
  const left = Math.round((targetMs - now) / 60000);
  const ready = accepted && !!order.readyAt;
  const late = accepted && !ready && left < 0;
  const state = !accepted ? "new" : ready ? "ready" : late ? "late" : isLater ? "later" : "progress";
  const readyMin = ready && order.readyAt?.toDate ? Math.max(0, Math.round((now - order.readyAt.toDate().getTime()) / 60000)) : 0;
  const items = order.items || [];
  return {
    accepted,
    isDelivery,
    targetMs,
    left,
    late,
    ready,
    // the big button at the bottom: what happens next
    action: !accepted ? "accept" : ready ? "done" : "ready",
    doneText: isDelivery ? "Out for delivery" : "Mark picked up",
    state,
    stateText: { new: "New", progress: "In progress", late: "Late", later: "Scheduled", ready: "Ready" }[state],
    timeLabel: ready
      ? isDelivery ? "Waiting for driver" : "Waiting"
      : late ? "Late by" : isLater ? (isDelivery ? "Deliver at" : "Pickup at") : isDelivery ? "Delivered in" : "Ready in",
    timeValue: ready ? shortMinutes(readyMin) : isLater && accepted ? clockFor(targetMs) : shortMinutes(Math.abs(left)),
    clockTime: !ready && isLater && accepted,
    placedMin: order.createdAt?.toDate ? Math.max(0, Math.round((now - order.createdAt.toDate().getTime()) / 60000)) : null,
    items,
    count: items.reduce((t, it) => t + (Number(it.qty) || 1), 0),
    addrText: addressText(order.deliveryAddress) || order.location,
    extraPay: order.fees?.tipCents > 0 || order.doorPayment ? paymentLineFor(order, formatMoney) : null,
    payText: payText(order),
  };
}

export const HEAD_COLORS = { new: "#0b7a3b", progress: "#1f3fd1", late: "#d32f2f", later: "#5b2d8e", ready: "#7a1735" };
export { Icon, Detail };

export default function KitchenOrderCard({
  order,
  now,
  dueMs,
  isLater,
  scheduledLabel,
  waitTimes,
  adjust,
  busy,
  flash,
  onOpen,
  onNudge,
  onMove,
  onAccept,
  acceptProblem, // text of the last failed Accept (pages/kitchen.js), or undefined
  onComplete,
  onReady,
  onPrint,
}) {
  const v = orderView(order, { now, dueMs, isLater, waitTimes, adjust });
  const { accepted, isDelivery, targetMs, state, stateText, timeLabel, placedMin, items, count, addrText, extraPay } = v;
  const nudge = (step) => (accepted ? onMove(order.id, step) : onNudge(order.id, step));
  // tapping the card (not one of its buttons) opens the full-screen view
  const open = (e) => {
    if (e.target.closest("button, a, input, select, textarea")) return;
    onOpen?.(order.id);
  };

  return (
    <article id={`order-${order.id}`} className={`kc kc--${state}${flash ? " kc--flash" : ""}`} onClick={open}>
      <header className="kc-head">
        <div className="kc-head__row">
          <span>{stateText}</span>
          <span>{timeLabel}</span>
        </div>
        <div className="kc-head__row kc-head__main">
          <span className="kc-name">{order.contact?.name || "N/A"}</span>
          <span className="kc-time">
            <span className={`kc-time__value${v.clockTime ? " kc-time__value--clock" : ""}`}>{v.timeValue}</span>
            {!v.ready && (
            <span className="kc-steps">
              <button type="button" aria-label={`${TIME_STEP} minutes later`} disabled={busy} onClick={() => nudge(TIME_STEP)}>
                +{TIME_STEP}
              </button>
              <button type="button" aria-label={`${TIME_STEP} minutes sooner`} disabled={busy} onClick={() => nudge(-TIME_STEP)}>
                -{TIME_STEP}
              </button>
            </span>
            )}
          </span>
        </div>
      </header>

      <div className="kc-sub">
        <span>{isDelivery ? "Delivery" : "Carryout"}</span>
        {v.ready && order.autoReady && <span className="kc-auto">Auto ready</span>}
        {customerBadges(order).map((b) => (
          <span key={b.kind} className={`kc-cust kc-cust--${b.kind}`}>{b.text}</span>
        ))}
        <span className={`kc-pay${order.paid ? " kc-pay--paid" : ""}`}>{v.payText}</span>
      </div>

      <div className="kc-scroll">
        <div className="kc-facts">
          <div className="kc-fact">
            <Icon name="clock" />
            <span>
              {scheduledLabel
                ? `Scheduled: ${scheduledLabel}`
                : `${isDelivery ? "Deliver by" : "Pickup at"} ${clockFor(targetMs)}`}
            </span>
          </div>
          <div className="kc-fact">
            <Icon name="bag" />
            <span>
              {count} item{count === 1 ? "" : "s"}
            </span>
          </div>
          <div className="kc-fact">
            <Icon name="phone" />
            <span>{order.contact?.phone || "N/A"}</span>
          </div>
          {isDelivery && (
            <div className="kc-fact">
              <Icon name="pin" />
              <span>
                {addrText || "N/A"}
                {isDelivery && addressDetailLines(order.deliveryAddress).length > 0 && (
                  <span className="kc-addr-extra">{"\n"}{addressDetailLines(order.deliveryAddress).join("\n")}</span>
                )}
                {order.delivery?.minutes != null && (
                  <span className="kc-muted">
                    {"\n"}
                    {order.delivery.minutes} min drive{order.delivery.km ? `, ${order.delivery.km} km` : ""}
                  </span>
                )}
                {deliveryCheckText(order) && <span className="kc-addr-check">{"\n"}{deliveryCheckText(order)}</span>}
              </span>
            </div>
          )}
          {placedMin != null && (
            <div className="kc-fact kc-muted">
              <Icon name="timer" />
              <span>
                Placed {clockText(order.createdAt)} ({shortMinutes(placedMin)} ago)
              </span>
            </div>
          )}
        </div>

        {order.orderNote && <div className="kc-note">Order note: {order.orderNote}</div>}

        <ul className="kc-items">
          {items.map((it, i) => {
            const { title, lines, parts } = kitchenItemLines(it);
            const qty = Number(it.qty) || 1;
            const price = Number.isFinite(it.lineCents) ? formatMoney(it.lineCents) : "";
            return (
              <li key={i}>
                <span className={`kc-qty${qty > 1 ? " kc-qty--many" : ""}`}>{qty}</span>
                <div className="kc-item">
                  <div className="kc-item__top">
                    <span className="kc-item__name">{title}</span>
                    <span className="kc-item__price">{price}</span>
                  </div>
                  <Detail lines={lines} />
                  {parts.map((p, j) => (
                    <div key={j} className="kc-part">
                      <div className="kc-part__name">
                        {p.title.toLowerCase() === p.label.toLowerCase() ? p.title : `${p.label}: ${p.title}`}
                      </div>
                      <Detail lines={p.lines} />
                    </div>
                  ))}
                  {it.note && <div className="kc-item__note">Note: {it.note}</div>}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="kc-total">
          <KitchenPrices order={order} />
        </div>
        {extraPay && <div className="kc-extra">{extraPay}</div>}
        {order.edits?.length > 0 && (
          <div className="kc-edited">Edited, taken off:{"\n"}{order.edits.map((e) => removedText(e.removed)).join("\n")}</div>
        )}

        <div className="kc-tools">
          <button type="button" className="kc-tool" onClick={() => onPrint(order)}>
            Print
          </button>
          {v.ready && (
            <button type="button" className="kc-tool" onClick={() => onReady(order.id, false)}>
              Not ready yet
            </button>
          )}
          <KitchenEditCancel order={order} />
        </div>
      </div>

      <footer className="kc-foot">
        {v.action === "done" ? (
          <button type="button" className="kc-action kc-action--done" onClick={() => onComplete(order)}>
            {v.doneText}
          </button>
        ) : v.action === "ready" ? (
          <button type="button" className="kc-action" onClick={() => onReady(order.id, true)}>
            Mark ready
          </button>
        ) : (
          <>
            {acceptProblem && !busy && <div className="kc-accept-err" role="alert">{acceptProblem}</div>}
            <button type="button" className="kc-action kc-action--accept" disabled={busy} onClick={() => onAccept(order.id)}>
              {busy ? "Accepting..." : acceptProblem ? "Try Accept again" : "Accept order"}
            </button>
          </>
        )}
      </footer>

      <style jsx>{`
        .kc {
          --head: #0b7a3b;
          flex: 0 0 340px;
          width: 340px;
          max-height: 100%;
          display: flex;
          flex-direction: column;
          border-radius: 22px;
          overflow: hidden;
          background: #fff;
          color: #111;
          scroll-snap-align: start;
          cursor: pointer;
        }
        .kc--progress { --head: #1f3fd1; }
        .kc--late { --head: #d32f2f; }
        .kc--later { --head: #5b2d8e; }
        .kc--ready { --head: #7a1735; }
        .kc--flash { box-shadow: 0 0 0 4px #fff, 0 0 0 8px var(--head); }
        .kc-head {
          padding: 14px 18px 14px;
          background: var(--head);
          color: #fff;
        }
        .kc-head__row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 17px;
          font-weight: 600;
        }
        .kc-head__main { margin-top: 2px; }
        .kc-name {
          min-width: 0;
          font-size: 30px;
          font-weight: 800;
          line-height: 1.1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .kc-time { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
        .kc-time__value { font-size: 30px; font-weight: 800; white-space: nowrap; }
        .kc-time__value--clock { font-size: 22px; }
        .kc-steps { display: flex; flex-direction: column; gap: 3px; }
        .kc-steps button {
          width: 46px;
          height: 28px;
          border: 0;
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.22);
          color: #fff;
          font-size: 15px;
          font-weight: 800;
          line-height: 1;
          cursor: pointer;
        }
        .kc-steps button:active { background: rgba(255, 255, 255, 0.4); }
        .kc-steps button:disabled { opacity: 0.5; }
        .kc-sub {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding: 12px 18px;
          border-bottom: 1px solid #e6e6e6;
          font-size: 18px;
          font-weight: 700;
        }
        .kc-pay { font-size: 15px; font-weight: 700; color: #8a5a00; text-align: right; }
        .kc-pay--paid { color: #0b7a3b; }
        /* readied by the timer, not by a tap */
        .kc-accept-err {
          margin-bottom: 8px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #fde3e3;
          border: 2px solid #c62828;
          color: #7a1010;
          font-size: 17px;
          font-weight: 700;
          line-height: 1.35;
          white-space: pre-line;
        }
        .kc-cust {
          font-size: 15px;
          font-weight: 700;
          border-radius: 999px;
          padding: 3px 10px;
          white-space: nowrap;
        }
        .kc-cust--new { background: #e3f4d9; color: #2f6b12; }
        .kc-cust--returning { background: #dde9fb; color: #1d4f99; }
        .kc-cust--newaddr { background: #fff3c4; color: #6b4a00; }
        .kc-auto {
          font-size: 15px;
          font-weight: 700;
          color: #fff;
          background: #6b6b6b;
          border-radius: 999px;
          padding: 3px 10px;
          white-space: nowrap;
        }
        .kc-scroll { flex: 1 1 auto; overflow-y: auto; -webkit-overflow-scrolling: touch; }
        .kc-facts {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 14px 18px;
          border-bottom: 1px solid #e6e6e6;
          font-size: 17px;
          font-weight: 600;
        }
        .kc-fact { display: flex; align-items: flex-start; gap: 12px; white-space: pre-line; }
        .kc-fact :global(svg) { flex: 0 0 auto; margin-top: -1px; }
        .kc-muted { color: #6b6b6b; font-weight: 500; }
        .kc-addr-check { color: #8a5a00; font-weight: 800; }
        .kc-addr-extra { font-weight: 800; }
        .kc-note {
          margin: 12px 18px 0;
          padding: 10px 12px;
          border-radius: 10px;
          background: #fff4cc;
          color: #4a3200;
          font-size: 17px;
          font-weight: 700;
          overflow-wrap: anywhere;
        }
        .kc-items { list-style: none; margin: 0; padding: 6px 18px 0; }
        .kc-items li {
          display: flex;
          gap: 12px;
          padding: 12px 0;
          border-bottom: 1px solid #efefef;
        }
        .kc-qty {
          flex: 0 0 auto;
          min-width: 22px;
          font-size: 18px;
          font-weight: 800;
          text-align: center;
        }
        .kc-qty--many {
          height: 26px;
          padding: 0 7px;
          border-radius: 6px;
          background: #111;
          color: #fff;
          line-height: 26px;
        }
        .kc-item { flex: 1; min-width: 0; }
        .kc-item__top { display: flex; justify-content: space-between; gap: 10px; }
        .kc-item__name { font-size: 18px; font-weight: 800; line-height: 1.25; }
        .kc-item__price { flex: 0 0 auto; font-size: 17px; font-weight: 700; }
        .kc-item :global(.kc-detail) {
          margin-top: 3px;
          font-size: 16px;
          font-weight: 500;
          color: #555;
          line-height: 1.3;
        }
        .kc-item :global(.kc-detail__label) { font-weight: 700; color: #333; }
        .kc-item :global(.kc-detail--alert),
        .kc-item :global(.kc-detail--alert .kc-detail__label) { color: #c62828; font-weight: 800; }
        .kc-part { margin-top: 8px; padding-left: 10px; border-left: 3px solid #e2e2e2; }
        .kc-part__name { font-size: 16px; font-weight: 800; }
        .kc-item__note {
          margin-top: 6px;
          padding: 4px 8px;
          border-radius: 6px;
          background: #fff4cc;
          color: #4a3200;
          font-size: 16px;
          font-weight: 700;
          overflow-wrap: anywhere;
        }
        .kc-total { padding: 12px 18px 2px; }
        .kc-extra { padding: 0 18px; font-size: 16px; font-weight: 600; color: #555; }
        .kc-edited {
          margin: 10px 18px 0;
          padding: 8px 12px;
          border-radius: 6px;
          background: #fff8e1;
          color: #8a5a00;
          font-size: 16px;
          font-weight: 700;
          white-space: pre-line;
        }
        .kc-tools {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          padding: 14px 18px 16px;
        }
        .kc-tool {
          padding: 10px 16px;
          border: 1px solid #d4d4d4;
          border-radius: 999px;
          background: #fff;
          color: #222;
          font: inherit;
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        }
        .kc-foot { padding: 12px 16px 16px; border-top: 1px solid #ececec; }
        .kc-action {
          width: 100%;
          padding: 18px;
          border: 0;
          border-radius: 999px;
          background: #e8e8ea;
          color: #111;
          font: inherit;
          font-size: 20px;
          font-weight: 800;
          cursor: pointer;
        }
        .kc-action:active { background: #d6d6d9; }
        .kc-action--accept { background: #0b7a3b; color: #fff; }
        .kc-action--done { background: #7a1735; color: #fff; }
        .kc-action--accept:active { background: #096331; }
        .kc-action:disabled { opacity: 0.6; cursor: wait; }
      `}</style>
    </article>
  );
}
