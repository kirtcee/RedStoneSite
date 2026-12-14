// components/DealCards.js
//
// The pieces every deal and combo builder is made of, so they all look and
// work the same (components/DealBuilder.js, components/ComboBuilder.js):
//   DealHeader      the deal's name, price and rule
//   DealStatus      one line saying what's left to do, or that it's ready
//   DealItemCard    an item in the deal: number, picture, what it is, Edit / Remove
//   DealEmptyCard   a spot still to fill (dashed)
//   DealUndoToast   "Removed 6 Wings. Undo" after a Remove
//   DealCta         the big bottom button ("Add 1 more item" / "Add Deal to Cart ($17.98)")
// Styles: styles/dealCards.css (dk- classes).
import React from "react";
import ItemCheck from "./ItemCheck";
import { pizzaSizeText } from "./Pricing";

export function DealHeader({ name, rule }) {
  return (
    <div className="dk-head">
      <div className="dk-head__name">{name}</div>
      {rule && <div className="dk-head__rule">{rule}</div>}
    </div>
  );
}

// ready: green with the check; otherwise yellow with the step number
export function DealStatus({ ready, step, children }) {
  return (
    <div className={`dk-status${ready ? " dk-status--ready" : ""}`} role="status" aria-live="polite">
      <span className="dk-status__icon">{ready ? <ItemCheck size={22} /> : <span className="dk-status__num">{step}</span>}</span>
      <span>{children}</span>
    </div>
  );
}

export function DealSectionTitle({ children }) {
  return <div className="dk-sec">{children}</div>;
}

export function DealItemCard({ n, img, title, details, onEdit, onRemove, flash, note }) {
  return (
    <div className={`dk-card${flash ? " dk-card--flash" : ""}`}>
      <span className="dk-card__n">{n}</span>
      {flash && (
        <span className="dk-card__added">
          <ItemCheck size={16} /> Added
        </span>
      )}
      {img && <img className="dk-card__img" src={img} alt="" />}
      <div className="dk-card__txt">
        <div className="dk-card__title">{title}</div>
        {details && <div className="dk-card__details">{details}</div>}
        {note && <div className="dk-card__note">{note}</div>}
      </div>
      {(onEdit || onRemove) && (
        <div className="dk-card__acts">
          {onEdit && (
            <button type="button" className="dk-btn dk-btn--edit" onClick={onEdit}>
              Edit
            </button>
          )}
          {onRemove && (
            <button type="button" className="dk-btn dk-btn--remove" onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// next: the spot to fill now (red outline). onClick: tapping opens its builder.
// action: the words on the right ("Customize", "Choose") so people know to tap.
// optional: an extra spot they may add (green, "Optional" tag), never required.
export function DealEmptyCard({ n, title, hint, next, onClick, action, optional }) {
  const Tag = onClick ? "button" : "div";
  const cls = `dk-empty${next ? " dk-empty--next" : ""}${optional ? " dk-empty--optional" : ""}`;
  return (
    <Tag type={onClick ? "button" : undefined} className={cls} onClick={onClick}>
      <span className="dk-empty__n">{optional ? "+" : n}</span>
      <span className="dk-empty__txt">
        {optional && <span className="dk-empty__tag">Optional</span>}
        <b>{title}</b>
        {hint && <span className="dk-empty__hint">{hint}</span>}
      </span>
      {action && (
        <span className="dk-empty__act" aria-hidden="true">
          {action} ›
        </span>
      )}
    </Tag>
  );
}

export function DealUndoToast({ text, onUndo }) {
  if (!text) return null;
  return (
    <div className="dk-toast" role="status">
      <span>{text}</span>
      <button type="button" className="dk-toast__undo" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}

export function DealCta({ enabled, label, onClick, sub }) {
  return (
    <div className="dk-cta-wrap">
      <button type="button" className={`dk-cta${enabled ? " dk-cta--on" : ""}`} disabled={!enabled} onClick={onClick}>
        {label}
      </button>
      {sub && <div className="dk-cta__sub">{sub}</div>}
    </div>
  );
}

// What a built item is, for its card: a short title and the details under it.
// unit: what the item builder returned. fallbackTitle: the deal's own label.
export function dealCardText(unit = {}, fallbackTitle = "Item") {
  const lines = String(unit.summary || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const isPizza = Array.isArray(unit.toppings) || unit.itemType === "pizza-byo";
  if (isPizza) {
    const isGF = unit.size === "gf" || unit.crust === "Gluten Free";
    const rest = lines.slice(1);
    const crust = !isGF && unit.crust && unit.crust !== "Original Hand Tossed" ? [unit.crust] : [];
    const details = [...crust, ...rest].join("\n") || "Cheese";
    return { title: `${pizzaSizeText(unit) || ""} Pizza`.trim(), details };
  }
  if (unit.itemType === "garlic-bread-choice") return { title: lines[0] || fallbackTitle, details: "" };
  if (unit.count && /wings/i.test(unit.summary || "")) {
    const first = (lines[0] || "").replace(/^\d+\s*×\s*\d+-piece Wings,?\s*/i, "");
    return { title: `${unit.count} Wings`, details: [first, ...lines.slice(1)].filter(Boolean).join("\n") };
  }
  // sides: the first line repeats the item ("1 × Poutine (Large)")
  if (/^\d+\s*×/.test(lines[0] || "")) {
    return { title: fallbackTitle, details: lines.slice(1).join("\n") };
  }
  return { title: fallbackTitle, details: lines.join("\n") };
}
