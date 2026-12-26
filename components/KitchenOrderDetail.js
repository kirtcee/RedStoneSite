// components/KitchenOrderDetail.js
//
// Full-screen view of one order on the kitchen tablet. Opens when staff tap
// an order card, or straight from the green "New order" screen.
//   top:    X (back to all orders), status and order number, customer name,
//           -5 / ready time / +5
//   left:   the items with prices, details and notes
//   right:  time, item count, carryout or delivery, payment; the customer
//           (tap to call), the address; Cancel Order
//   bottom: Print, and the big button: Accept order, then Mark ready, then
//           Mark picked up / Out for delivery
// It follows the live order, so after Accept it turns blue (In progress)
// and stays open until X.
import { deliveryCheckText } from "../utils/orderRules";
import { formatMoney } from "./Pricing";
import { kitchenItemLines } from "./KitchenItem";
import KitchenEditCancel from "./KitchenEditCancel";
import { removedText } from "../utils/orderEdit";
import { orderView, HEAD_COLORS, Icon, Detail, KitchenPrices } from "./KitchenOrderCard";
import { TIME_STEP, clockFor } from "../utils/orderTiming";
import { clockText, orderRef, addressDetailLines, customerBadges } from "../utils/orderText";

export default function KitchenOrderDetail({
  order,
  now,
  dueMs,
  isLater,
  scheduledLabel,
  waitTimes,
  adjust,
  busy,
  onClose,
  onNudge,
  onMove,
  onAccept,
  acceptProblem,
  onComplete,
  onReady,
  onPrint,
}) {
  if (!order) return null;
  const v = orderView(order, { now, dueMs, isLater, waitTimes, adjust });
  const nudge = (step) => (v.accepted ? onMove(order.id, step) : onNudge(order.id, step));
  const phone = order.contact?.phone || "";

  return (
    <div className="kd" role="dialog" aria-modal="true" aria-label={`Order for ${order.contact?.name || ""}`} style={{ "--head": HEAD_COLORS[v.state] }}>
      <header className="kd-head">
        <button type="button" className="kd-round" aria-label="Back to all orders" onClick={onClose}>
          ✕
        </button>
        <div className="kd-who">
          <div className="kd-who__top">
            {v.stateText} · #{orderRef(order.id)}
          </div>
          <div className="kd-who__name">{order.contact?.name || "N/A"}</div>
        </div>
        <div className="kd-time">
          {!v.ready && (
          <button type="button" className="kd-round kd-round--text" disabled={busy} onClick={() => nudge(-TIME_STEP)}>
            -{TIME_STEP}
          </button>
          )}
          <div className="kd-time__mid">
            <div className="kd-time__label">{v.timeLabel}</div>
            <div className="kd-time__value">{v.timeValue}</div>
          </div>
          {!v.ready && (
          <button type="button" className="kd-round kd-round--text" disabled={busy} onClick={() => nudge(TIME_STEP)}>
            +{TIME_STEP}
          </button>
          )}
        </div>
      </header>

      <div className="kd-main">
        <section className="kd-items">
          {order.orderNote && <div className="kd-note">"{order.orderNote}"</div>}
          {v.items.map((it, i) => {
            const { title, lines, parts } = kitchenItemLines(it);
            const qty = Number(it.qty) || 1;
            return (
              <div key={i} className="kd-item">
                <div className="kd-item__top">
                  <span className={`kd-qty${qty > 1 ? " kd-qty--many" : ""}`}>{qty}</span>
                  <span className="kd-item__name">{title}</span>
                  <span className="kd-item__price">{Number.isFinite(it.lineCents) ? formatMoney(it.lineCents) : ""}</span>
                </div>
                {it.note && <div className="kd-note kd-note--item">"{it.note}"</div>}
                <div className="kd-item__body">
                  <Detail lines={lines} />
                  {parts.map((p, j) => (
                    <div key={j} className="kd-part">
                      <div className="kd-part__name">
                        {p.title.toLowerCase() === p.label.toLowerCase() ? p.title : `${p.label}: ${p.title}`}
                      </div>
                      <Detail lines={p.lines} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="kd-total">
            <KitchenPrices order={order} />
          </div>
          {v.extraPay && <div className="kd-extra">{v.extraPay}</div>}
        </section>

        <aside className="kd-side">
          <div className="kd-box">
            <div className="kd-fact">
              <Icon name="clock" />
              <span>
                {scheduledLabel
                  ? `Scheduled: ${scheduledLabel}`
                  : `${v.isDelivery ? "Deliver by" : "Pickup at"} ${clockFor(v.targetMs)}`}
              </span>
            </div>
            <div className="kd-fact">
              <Icon name="bag" />
              <span>
                {v.count} item{v.count === 1 ? "" : "s"}
              </span>
            </div>
            {v.placedMin != null && (
              <div className="kd-fact kd-muted">
                <Icon name="timer" />
                <span>
                  Placed {clockText(order.createdAt)} ({v.placedMin} min ago)
                </span>
              </div>
            )}
            <div className="kd-rule" />
            <div className="kd-fact">
              <Icon name={v.isDelivery ? "pin" : "bag"} />
              <span>{v.isDelivery ? "Delivery" : "Carryout"}</span>
            </div>
            <div className="kd-fact">
              <Icon name="card" />
              <span className={order.paid ? "kd-paid" : "kd-unpaid"}>{v.payText}</span>
            </div>
          </div>

          <div className="kd-box">
            <div className="kd-label">Customer</div>
            <div className="kd-cust">{order.contact?.name || "N/A"}</div>
            {customerBadges(order).length > 0 && (
              <div className="kd-badges">
                {customerBadges(order).map((b) => (
                  <span key={b.kind} className={`kd-badge kd-badge--${b.kind}`}>{b.text}</span>
                ))}
              </div>
            )}
            {phone && (
              <a className="kd-pill" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                <Icon name="phone" />
                <span>{phone}</span>
              </a>
            )}
            {v.isDelivery && (
              <>
                <div className="kd-label kd-label--gap">Address</div>
                <div className="kd-addr">{v.addrText || "N/A"}</div>
                {addressDetailLines(order.deliveryAddress).map((l) => (
                  <div key={l} className="kd-addr">{l}</div>
                ))}
                {order.delivery?.minutes != null && (
                  <div className="kd-muted">
                    {order.delivery.minutes} min drive{order.delivery.km ? `, ${order.delivery.km} km` : ""}
                  </div>
                )}
                {deliveryCheckText(order) && <div className="kd-addr-check">{deliveryCheckText(order)}</div>}
              </>
            )}
          </div>

          <div className="kd-cancel">
            <KitchenEditCancel order={order} />
          </div>
        </aside>
      </div>

      <footer className="kd-foot">
        <button type="button" className="kd-round kd-round--light" aria-label="Print receipt" onClick={() => onPrint(order)}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
          </svg>
        </button>
        {v.ready && (
          <button type="button" className="kd-pill kd-pill--btn" onClick={() => onReady(order.id, false)}>
            Not ready yet
          </button>
        )}
        {v.ready && order.autoReady && <span className="kd-pill">Auto ready</span>}
        <span className="kd-foot__space" />
        {v.action === "done" ? (
          <button
            type="button"
            className="kd-action kd-action--done"
            onClick={() => {
              onComplete(order);
              onClose();
            }}
          >
            {v.doneText}
          </button>
        ) : v.action === "ready" ? (
          <button type="button" className="kd-action" onClick={() => onReady(order.id, true)}>
            Mark ready
          </button>
        ) : (
          <>
            {acceptProblem && !busy && <div className="kd-accept-err" role="alert">{acceptProblem}</div>}
            <button type="button" className="kd-action kd-action--accept" disabled={busy} onClick={() => onAccept(order.id)}>
              {busy ? "Accepting..." : acceptProblem ? "Try Accept again" : "Accept order"}
            </button>
          </>
        )}
      </footer>

      <style jsx>{`
        .kd {
          position: fixed;
          inset: 0;
          z-index: 800;
          display: flex;
          flex-direction: column;
          background: #fff;
          color: #111;
          font-family: var(--font-plain);
        }
        .kd-head {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px 18px;
          background: var(--head);
          color: #fff;
        }
        .kd-round {
          flex: 0 0 auto;
          width: 60px;
          height: 60px;
          border: 0;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.2);
          color: #fff;
          font: inherit;
          font-size: 24px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .kd-round:active { background: rgba(255, 255, 255, 0.35); }
        .kd-round:disabled { opacity: 0.5; }
        .kd-round--text { font-size: 22px; font-weight: 800; }
        .kd-round--light { background: #fff; color: #111; border: 1px solid #d4d4d4; }
        .kd-who { flex: 1; min-width: 0; }
        .kd-who__top { font-size: 17px; font-weight: 700; opacity: 0.9; }
        .kd-who__name {
          font-size: 32px;
          font-weight: 800;
          line-height: 1.1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .kd-time { display: flex; align-items: center; gap: 14px; }
        .kd-time__mid { min-width: 96px; text-align: center; }
        .kd-time__label { font-size: 17px; font-weight: 700; opacity: 0.9; }
        .kd-time__value { font-size: 32px; font-weight: 800; line-height: 1.1; white-space: nowrap; }
        .kd-main {
          flex: 1 1 auto;
          min-height: 0;
          display: grid;
          grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr);
        }
        .kd-items { overflow-y: auto; padding: 8px 20px 24px; }
        .kd-item { padding: 16px 0; border-bottom: 1px solid #ececec; }
        .kd-item__top { display: flex; align-items: baseline; gap: 14px; }
        .kd-qty { min-width: 24px; font-size: 21px; font-weight: 800; text-align: center; }
        .kd-qty--many { padding: 0 8px; border-radius: 6px; background: #111; color: #fff; }
        .kd-item__name { flex: 1; font-size: 21px; font-weight: 800; }
        .kd-item__price { font-size: 19px; font-weight: 600; color: #555; }
        .kd-item__body { padding-left: 38px; }
        .kd-item__body :global(.kc-detail) { margin-top: 5px; font-size: 18px; font-weight: 500; color: #555; }
        .kd-item__body :global(.kc-detail__label) { font-weight: 700; color: #333; }
        .kd-item__body :global(.kc-detail--alert),
        .kd-item__body :global(.kc-detail--alert .kc-detail__label) { color: #c62828; font-weight: 800; }
        .kd-part { margin-top: 10px; padding-left: 12px; border-left: 3px solid #e2e2e2; }
        .kd-part__name { font-size: 18px; font-weight: 800; }
        .kd-note {
          margin: 12px 0 4px;
          padding: 12px 16px;
          border-radius: 12px;
          background: #fbe9b7;
          color: #5a3d00;
          font-size: 19px;
          font-weight: 600;
          overflow-wrap: anywhere;
        }
        .kd-note--item { margin-left: 38px; }
        .kd-total { padding: 14px 0 2px; max-width: 520px; }
        .kd-extra { font-size: 17px; font-weight: 600; color: #555; }
        .kd-side {
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding: 16px;
          background: #f2f2f4;
        }
        .kd-box { padding: 16px; border: 1px solid #e3e3e6; border-radius: 16px; background: #fff; }
        .kd-fact { display: flex; align-items: center; gap: 12px; padding: 5px 0; font-size: 18px; font-weight: 700; }
        .kd-fact :global(svg) { flex: 0 0 auto; }
        .kd-rule { margin: 8px 0; border-top: 1px solid #e6e6e6; }
        .kd-muted { color: #6b6b6b; font-weight: 500; }
        .kd-paid { color: #0b7a3b; }
        .kd-unpaid { color: #8a5a00; }
        .kd-label { font-size: 16px; font-weight: 600; color: #6b6b6b; }
        .kd-label--gap { margin-top: 14px; }
        .kd-cust { margin: 2px 0 10px; font-size: 21px; font-weight: 800; }
        .kd-addr { font-size: 18px; font-weight: 700; }
        .kd-addr-check { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: #fff3c4; color: #6b4a00; font-size: 18px; font-weight: 700; }
        .kd-accept-err {
          margin-bottom: 10px;
          padding: 12px 14px;
          border-radius: 10px;
          background: #fde3e3;
          border: 2px solid #c62828;
          color: #7a1010;
          font-size: 18px;
          font-weight: 700;
          line-height: 1.35;
          white-space: pre-line;
        }
        .kd-badges { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 10px; }
        .kd-badge { font-size: 16px; font-weight: 700; border-radius: 999px; padding: 4px 12px; }
        .kd-badge--new { background: #e3f4d9; color: #2f6b12; }
        .kd-badge--returning { background: #dde9fb; color: #1d4f99; }
        .kd-badge--newaddr { background: #fff3c4; color: #6b4a00; }
        .kd-pill {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          padding: 12px 20px;
          border: 1px solid #cfcfd3;
          border-radius: 999px;
          color: #111;
          font-size: 18px;
          font-weight: 700;
          text-decoration: none;
        }
        .kd-cancel { padding: 0 2px; }
        .kd-foot {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 18px;
          border-top: 1px solid #e6e6e6;
          background: #fff;
        }
        .kd-foot__space { flex: 1; }
        .kd-action {
          min-width: 320px;
          padding: 18px 28px;
          border: 0;
          border-radius: 999px;
          background: #e8e8ea;
          color: #111;
          font: inherit;
          font-size: 21px;
          font-weight: 800;
          cursor: pointer;
        }
        .kd-action--accept { background: #0b7a3b; color: #fff; }
        .kd-action--done { background: #7a1735; color: #fff; }
        .kd-pill--btn { background: #fff; font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; }
        .kd-action:disabled { opacity: 0.6; cursor: wait; }
        @media (max-width: 760px) {
          .kd-main { grid-template-columns: 1fr; overflow-y: auto; }
          .kd-items, .kd-side { overflow: visible; }
          .kd-action { min-width: 0; flex: 1; }
          .kd-time__value, .kd-who__name { font-size: 26px; }
        }
      `}</style>
    </div>
  );
}
