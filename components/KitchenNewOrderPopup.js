// components/KitchenNewOrderPopup.js
//
// Full-screen green "NEW ORDER" popup on the kitchen screen. Shows the
// oldest order that hasn't been accepted (and hasn't been opened with
// VIEW ORDER): who, carryout or delivery, when, what, the total, plus the
// -5 / +5 time buttons and ACCEPT. VIEW ORDER closes it and jumps to the
// ticket (the sound keeps ringing until the order is accepted).
import { formatMoney } from "./Pricing";
import { kitchenItemLines } from "./KitchenItem";
import { TIME_STEP, acceptReadyMs, clockFor } from "../utils/orderTiming";
import { formatScheduleText } from "../utils/orderText";

export default function KitchenNewOrderPopup({ order, moreCount, waitTimes, adjust, now, busy, onNudge, onAccept, onView, soundOff, onEnableSound }) {
  if (!order) return null;
  const isDelivery = order.serviceMethod === "Delivery";
  const readyMs = acceptReadyMs(order, waitTimes, adjust || 0, now);
  const mins = Math.max(0, Math.round((readyMs - now) / 60000));
  const scheduled =
    order.orderTiming === "later" && order.schedule?.date
      ? formatScheduleText(order.schedule.date, order.schedule.time)
      : null;
  const pay = order.cardStatus === "held" || order.paid ? "Paid by card" : isDelivery ? "Pay at door" : "Pay at store";

  return (
    <div className="nop" role="alertdialog" aria-modal="true" aria-label="New order">
      <div className="nop__inner">
        <div className="nop__head">
          NEW ORDER
          {moreCount > 0 && <span className="nop__more">+{moreCount} more waiting</span>}
        </div>

        <div className="nop__facts">
          <div className="nop__name">{order.contact?.name || "N/A"}</div>
          <div className="nop__row">
            <span className="nop__chip">{isDelivery ? "DELIVERY" : "CARRYOUT"}</span>
            <span className="nop__chip">{scheduled ? `SCHEDULED: ${scheduled}` : "ASAP"}</span>
            <span className="nop__chip">{pay}</span>
          </div>
          <ul className="nop__items">
            {(order.items || []).map((it, i) => (
              <li key={i}>
                <strong>{it.qty || 1}×</strong> {kitchenItemLines(it).title}
              </li>
            ))}
          </ul>
          <div className="nop__total">{order.totalCents != null ? formatMoney(order.totalCents) : ""}</div>
        </div>

        <div className="nop__time">
          <button type="button" className="nop__step" onClick={() => onNudge(order.id, -TIME_STEP)}>
            -{TIME_STEP}
          </button>
          <div className="nop__when">
            {isDelivery ? "Delivered" : "Ready"} in {mins} min
            <span>at {clockFor(readyMs)}</span>
          </div>
          <button type="button" className="nop__step" onClick={() => onNudge(order.id, TIME_STEP)}>
            +{TIME_STEP}
          </button>
        </div>

        {soundOff && (
          <button type="button" className="nop__sound" onClick={onEnableSound}>
            🔇 Sound is off. Tap here to turn on order sounds.
          </button>
        )}

        <div className="nop__actions">
          <button type="button" className="nop__view" onClick={() => onView(order.id)}>
            VIEW ORDER
          </button>
          <button type="button" className="nop__accept" disabled={busy} onClick={() => onAccept(order.id)}>
            {busy ? "ACCEPTING..." : "ACCEPT ORDER"}
          </button>
        </div>
      </div>

      <style jsx>{`
        .nop {
          position: fixed;
          inset: 0;
          z-index: 10000;
          display: flex;
          padding: 16px;
          background: #138a36;
          color: #fff;
          font-family: var(--font-plain);
          animation: nop-pulse 1.6s ease-in-out infinite;
          overflow-y: auto;
        }
        @keyframes nop-pulse {
          0%, 100% { background: #138a36; }
          50% { background: #1fae4a; }
        }
        .nop__inner {
          width: 100%;
          max-width: 720px;
          margin: auto; /* centred, but scrolls instead of cutting off the top */
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .nop__head {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          font-size: clamp(44px, 8vw, 64px);
          font-weight: 900;
          letter-spacing: 1px;
          line-height: 1;
        }
        .nop__more {
          font-size: 22px;
          font-weight: 800;
          padding: 6px 12px;
          border-radius: 999px;
          background: rgba(0, 0, 0, 0.25);
        }
        .nop__facts {
          padding: 16px 18px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.18);
        }
        .nop__name { font-size: 30px; font-weight: 900; }
        .nop__row { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
        .nop__chip {
          padding: 5px 10px;
          border-radius: 6px;
          background: #fff;
          color: #0e5e25;
          font-size: 18px;
          font-weight: 800;
        }
        .nop__items {
          list-style: none;
          margin: 0;
          padding: 0;
          font-size: 20px;
          font-weight: 600;
          line-height: 1.45;
          max-height: 30vh;
          overflow-y: auto;
          text-transform: uppercase;
        }
        .nop__total { margin-top: 8px; font-size: 26px; font-weight: 900; text-align: right; }
        .nop__time { display: flex; align-items: center; gap: 12px; }
        .nop__when {
          flex: 1;
          text-align: center;
          font-size: 28px;
          font-weight: 900;
          line-height: 1.15;
        }
        .nop__when span { display: block; font-size: 20px; font-weight: 700; opacity: 0.9; }
        .nop__step {
          min-width: 90px;
          padding: 16px 10px;
          border: 3px solid #fff;
          border-radius: 10px;
          background: transparent;
          color: #fff;
          font-size: 28px;
          font-weight: 900;
          cursor: pointer;
        }
        .nop__step:active { background: rgba(255, 255, 255, 0.2); }
        .nop__sound {
          padding: 12px;
          border: 0;
          border-radius: 10px;
          background: #ffe08a;
          color: #4a3200;
          font-size: 20px;
          font-weight: 800;
          cursor: pointer;
        }
        .nop__actions { display: grid; grid-template-columns: 1fr 2fr; gap: 12px; }
        .nop__view,
        .nop__accept {
          padding: 22px 12px;
          border-radius: 12px;
          font-size: 26px;
          font-weight: 900;
          cursor: pointer;
        }
        .nop__view { border: 3px solid #fff; background: transparent; color: #fff; }
        .nop__accept { border: 0; background: #fff; color: #0e5e25; }
        .nop__accept:disabled { opacity: 0.7; cursor: wait; }
        @media (prefers-reduced-motion: reduce) {
          .nop { animation: none; }
        }
      `}</style>
    </div>
  );
}
