// components/KitchenSheet.js
//
// Pop-up panel on the kitchen screen (ordering on/off, sold out, wait
// times). Opens from the buttons in the top bar; tap Done or outside it to
// close. The NEW ORDER popup always shows on top of it.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Drawn into the kitchen screen's root (not where it's opened from): the
// Glass look's blur on a card or the order view would otherwise trap a
// full-screen pop-up inside that card.
export default function KitchenSheet(props) {
  const [target, setTarget] = useState(null);
  useEffect(() => setTarget(document.querySelector(".kitchen") || document.body), []);
  if (!target) return null;
  return createPortal(<Sheet {...props} />, target);
}

function Sheet({ title, onClose, children }) {
  return (
    <div className="ks" role="dialog" aria-modal="true" aria-label={title}
      onClick={(e) => {
        e.stopPropagation(); // (React passes clicks up to where it was opened from, e.g. a card)
        onClose();
      }}
    >
      <div className="ks__card" onClick={(e) => e.stopPropagation()}>
        <div className="ks__head">
          <span className="ks__title">{title}</span>
          <button type="button" className="ks__done" onClick={onClose}>
            Done
          </button>
        </div>
        <div className="ks__body">{children}</div>
      </div>
      <style jsx>{`
        .ks {
          position: fixed;
          inset: 0;
          z-index: 900;
          display: flex;
          padding: 16px;
          background: rgba(0, 0, 0, 0.55);
          overflow-y: auto;
          font-family: var(--font-plain);
        }
        .ks__card {
          width: 100%;
          max-width: 820px;
          margin: auto;
          max-height: calc(100vh - 32px);
          display: flex;
          flex-direction: column;
          border-radius: 12px;
          background: #fff;
          color: #111;
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.35);
        }
        .ks__head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 14px 16px;
          border-bottom: 1px solid #ddd;
        }
        .ks__title { font-size: 22px; font-weight: 800; text-transform: uppercase; }
        .ks__done {
          padding: 10px 22px;
          border: 0;
          border-radius: 8px;
          background: #111;
          color: #fff;
          font-family: var(--font-plain);
          font-size: 18px;
          font-weight: 800;
          cursor: pointer;
        }
        .ks__body { padding: 14px 16px 18px; overflow-y: auto; }
      `}</style>
    </div>
  );
}
