// components/KitchenNewOrderPopup.js
//
// Full-screen green "New order" alert on the kitchen screen. No order
// details: just how many new orders are waiting and "Tap to view and
// confirm". Tapping anywhere opens the oldest one full screen (where it's
// accepted); X closes the alert and goes back to the board. The sound keeps
// playing until every new order is accepted.
export default function KitchenNewOrderPopup({ count, onOpen, onClose, soundOff, onEnableSound }) {
  if (!count) return null;
  return (
    <div className="nop" role="alertdialog" aria-modal="true" aria-label="New order" onClick={onOpen}>
      <button
        type="button"
        className="nop__x"
        aria-label="Close"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        ✕
      </button>
      <div className="nop__circle">{count}</div>
      <div className="nop__title">{count === 1 ? "New order" : "New orders"}</div>
      <div className="nop__sub">Tap to view and confirm</div>
      {soundOff && (
        <button
          type="button"
          className="nop__sound"
          onClick={(e) => {
            e.stopPropagation();
            onEnableSound();
          }}
        >
          Sound is off. Tap here to turn it on.
        </button>
      )}

      <style jsx>{`
        .nop {
          position: fixed;
          inset: 0;
          z-index: 10000;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 24px;
          background: #138a3c;
          color: #fff;
          font-family: var(--font-plain);
          text-align: center;
          cursor: pointer;
          animation: nop-in 0.25s ease-out;
        }
        @keyframes nop-in {
          from { opacity: 0; transform: scale(1.03); }
          to { opacity: 1; transform: none; }
        }
        .nop__x {
          position: absolute;
          top: 22px;
          right: 22px;
          width: 64px;
          height: 64px;
          border: 0;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.22);
          color: #fff;
          font-size: 26px;
          cursor: pointer;
        }
        .nop__circle {
          width: min(240px, 40vh);
          height: min(240px, 40vh);
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          background: #fff;
          color: #138a3c;
          font-size: min(130px, 22vh);
          font-weight: 900;
          line-height: 1;
          animation: nop-pulse 1.4s ease-in-out infinite;
        }
        @keyframes nop-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.45); }
          50% { box-shadow: 0 0 0 26px rgba(255, 255, 255, 0); }
        }
        .nop__title { margin-top: 18px; font-size: clamp(40px, 7vw, 64px); font-weight: 800; }
        .nop__sub { font-size: clamp(22px, 3.4vw, 30px); font-weight: 700; opacity: 0.75; }
        .nop__sound {
          margin-top: 18px;
          padding: 12px 22px;
          border: 0;
          border-radius: 999px;
          background: #ffe08a;
          color: #4a3200;
          font: inherit;
          font-size: 19px;
          font-weight: 800;
          cursor: pointer;
        }
        @media (prefers-reduced-motion: reduce) {
          .nop, .nop__circle { animation: none; }
        }
      `}</style>
    </div>
  );
}
