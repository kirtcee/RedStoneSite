// components/KitchenPastOrders.js
//
// The kitchen's "Order History" panel: completed orders for a chosen day or
// period, newest first, with totals (orders and money, split by how they
// paid) and a search box (customer name, phone number, or order number).
// For "where's my order?" calls, refunds and cashing out. Each order can be
// opened to see its items, reprinted, or put back on the live board.
//
// Loads up to 300 orders for the period; "Load More" fetches 300 more.
// Uses the same Firestore index as the live board (completed + createdAt).
import { sourceLabel } from "../utils/attribution";
import { cancelReasonLabel } from "../utils/cancelReasons";
import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, orderBy, query, where, limit, doc, updateDoc, Timestamp } from "firebase/firestore";
import { torontoParts, torontoToDate, addDays } from "../utils/storeHours";
import { db } from "../utils/firebaseConfig";
import { orderRef } from "../utils/orderText";
import { formatMoney } from "./Pricing";

const PAGE = 300;
// first day and the day after the last (Toronto dates)
const RANGES = [
  { key: "today", label: "Today", from: 0, to: 1 },
  { key: "yesterday", label: "Yesterday", from: -1, to: 0 },
  { key: "7", label: "Last 7 Days", from: -6, to: 1 },
  { key: "30", label: "Last 30 Days", from: -29, to: 1 },
];
const digits = (s) => String(s || "").replace(/\D/g, "");

function when(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  if (!d) return "N/A";
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
  });
}

export default function KitchenPastOrders({ open, onClose, describeItem, onPrint }) {
  const [count, setCount] = useState(PAGE);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(null);
  const [rangeKey, setRangeKey] = useState("today");
  const range = RANGES.find((r) => r.key === rangeKey) || RANGES[0];
  const today = open ? torontoParts().date : "";

  useEffect(() => {
    if (!open || !today) return undefined;
    setLoading(true);
    const start = Timestamp.fromDate(torontoToDate(addDays(today, range.from), "00:00"));
    const end = Timestamp.fromDate(torontoToDate(addDays(today, range.to), "00:00"));
    const q = query(
      collection(db, "orders"),
      where("completed", "==", true),
      where("createdAt", ">=", start),
      where("createdAt", "<", end),
      orderBy("createdAt", "desc"),
      limit(count)
    );
    return onSnapshot(
      q,
      (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.warn("Past orders failed", err?.code);
        setError(err.message || "Couldn't load past orders.");
        setLoading(false);
      }
    );
  }, [open, count, today, range.from, range.to]);

  const results = useMemo(() => {
    const t = search.trim().toLowerCase();
    if (!t) return orders;
    const td = digits(t);
    return orders.filter(
      (o) =>
        String(o.contact?.name || "").toLowerCase().includes(t) ||
        (td.length >= 3 && digits(o.contact?.phone).includes(td)) ||
        o.id.toLowerCase().includes(t)
    );
  }, [orders, search]);

  // totals for what's listed (cancelled orders don't count)
  const totals = useMemo(() => {
    const t = { count: 0, cents: 0, online: 0, onlineCount: 0, person: 0, personCount: 0, cancelled: 0 };
    for (const o of results) {
      if (o.cancelled) {
        t.cancelled += 1;
        continue;
      }
      const c = o.totalCents || 0;
      t.count += 1;
      t.cents += c;
      if (o.paid) {
        t.online += c;
        t.onlineCount += 1;
      } else {
        t.person += c;
        t.personCount += 1;
      }
    }
    return t;
  }, [results]);

  // "Where orders came from" (utils/attribution.js), biggest first
  const sources = useMemo(() => {
    const by = {};
    for (const o of results) {
      if (o.cancelled) continue;
      const k = sourceLabel(o.source);
      by[k] = by[k] || { label: k, count: 0, cents: 0 };
      by[k].count += 1;
      by[k].cents += o.totalCents || 0;
    }
    return Object.values(by).sort((a, b) => b.cents - a.cents);
  }, [results]);
  const [showSources, setShowSources] = useState(false);

  const reopen = async (o) => {
    if (!window.confirm(`Put the order for ${o.contact?.name || "this customer"} back on the live board?`)) return;
    try {
      await updateDoc(doc(db, "orders", o.id), { completed: false });
    } catch (err) {
      alert("Couldn't reopen the order. Check the connection and try again.");
    }
  };

  if (!open) return null;

  return (
    <div className="po-backdrop" onClick={onClose}>
      <div className="po" role="dialog" aria-label="Order history" onClick={(e) => e.stopPropagation()}>
        <div className="po-head">
          <h2>Order History</h2>
          <button type="button" className="po-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="po-ranges" role="radiogroup" aria-label="Which days">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={r.key === rangeKey}
              className={r.key === rangeKey ? "is-on" : ""}
              onClick={() => {
                setRangeKey(r.key);
                setCount(PAGE);
                setExpanded(null);
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="po-totals">
          <div className="po-total">
            <span>Orders</span>
            <strong>{loading ? "..." : totals.count}</strong>
          </div>
          <div className="po-total">
            <span>Total</span>
            <strong>{loading ? "..." : formatMoney(totals.cents)}</strong>
          </div>
          <div className="po-total">
            <span>Paid Online</span>
            <strong>{loading ? "..." : formatMoney(totals.online)}</strong>
            <small>{totals.onlineCount} order{totals.onlineCount === 1 ? "" : "s"}</small>
          </div>
          <div className="po-total">
            <span>Paid in Person</span>
            <strong>{loading ? "..." : formatMoney(totals.person)}</strong>
            <small>{totals.personCount} order{totals.personCount === 1 ? "" : "s"}</small>
          </div>
        </div>
        {!loading && sources.length > 0 && (
          <div className="po-src">
            <button type="button" className="po-src__toggle" onClick={() => setShowSources((v) => !v)} aria-expanded={showSources}>
              Where orders came from {showSources ? "▾" : "▸"}
            </button>
            {showSources && (
              <div className="po-src__list">
                {sources.map((r) => (
                  <div key={r.label} className="po-src__row">
                    <span>{r.label}</span>
                    <span>
                      {r.count} order{r.count === 1 ? "" : "s"}
                    </span>
                    <strong>{formatMoney(r.cents)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <input
          className="po-search"
          type="search"
          placeholder="Search by name, phone number or order number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="po-note">
          {loading
            ? "Loading..."
            : error
            ? error
            : `${search.trim() ? `${results.length} of ${orders.length}` : orders.length} completed order${orders.length === 1 ? "" : "s"}${
                totals.cancelled ? ` (${totals.cancelled} cancelled, not in the totals)` : ""
              }. Orders still on the board aren't counted until they're picked up or out for delivery.`}
        </div>

        <div className="po-list">
          {results.map((o) => {
            const isOpen = expanded === o.id;
            return (
              <div key={o.id} className="po-row">
                <button type="button" className="po-row__main" onClick={() => setExpanded(isOpen ? null : o.id)}>
                  <span className="po-row__name">{o.contact?.name || "N/A"}</span>
                  <span className="po-row__phone">{o.contact?.phone || "N/A"}</span>
                  <span className="po-row__when">{when(o.createdAt)}</span>
                  <span className="po-row__svc">{o.serviceMethod || "N/A"}</span>
                  <span className={`po-row__pay${o.paid ? " is-paid" : ""}`}>
                    {o.cancelled
                      ? `CANCELLED${o.refundId ? ", refunded" : ""}`
                      : o.paid
                      ? "Paid Online"
                      : "Paid in Person"}
                  </span>
                  <span className="po-row__total">{o.totalCents != null ? formatMoney(o.totalCents) : "N/A"}</span>
                  <span className="po-row__toggle" aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
                </button>
                {isOpen && (
                  <div className="po-row__more">
                    <div className="po-row__id">Order #{orderRef(o.id)}</div>
                    {o.cancelled && (
                      <div className="po-row__addr">
                        Cancelled: {cancelReasonLabel(o.cancelReason)}
                        {o.refundCents ? `, ${formatMoney(o.refundCents)} refunded to their card` : ""}
                      </div>
                    )}
                    {o.deliveryAddress && (
                      <div className="po-row__addr">
                        Deliver to:{" "}
                        {[
                          o.deliveryAddress.street,
                          o.deliveryAddress.suite ? `Unit ${o.deliveryAddress.suite}` : "",
                          o.deliveryAddress.city,
                          o.deliveryAddress.postal,
                        ]
                          .filter(Boolean)
                          .join(", ") || "N/A"}
                      </div>
                    )}
                    {o.orderNote && <div className="po-row__addr">Order note: {o.orderNote}</div>}
                    <ul>
                      {(o.items || []).map((it, i) => (
                        <li key={i}>
                          <strong>{it.qty || 1}×</strong> {describeItem(it)}
                        </li>
                      ))}
                    </ul>
                    <div className="po-row__btns">
                      <button type="button" onClick={() => onPrint(o)}>🖨️ Print Receipt</button>
                      {!o.cancelled && (
                        <button type="button" onClick={() => reopen(o)}>Reopen</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!loading && !error && orders.length >= count && (
          <button type="button" className="po-more" onClick={() => setCount((c) => c + PAGE)}>
            Load More
          </button>
        )}
      </div>

      <style jsx>{`
        .po-backdrop {
          position: fixed;
          inset: 0;
          z-index: 5000; /* above the site header */
          display: flex;
          justify-content: center;
          align-items: flex-start;
          padding: 24px 12px;
          background: rgba(0, 0, 0, 0.45);
          overflow-y: auto;
          font-family: var(--font-plain);
        }
        .po {
          width: min(980px, 100%);
          padding: 18px;
          border-radius: 12px;
          background: #fff;
          box-shadow: 0 16px 40px rgba(0, 0, 0, 0.3);
        }
        .po-head { display: flex; justify-content: space-between; align-items: center; }
        .po-head h2 { margin: 0; font-size: 24px; }
        .po-close { border: 0; background: none; font-size: 26px; cursor: pointer; padding: 4px 8px; }
        .po-search {
          width: 100%;
          margin: 12px 0 6px;
          padding: 12px 14px;
          border: 2px solid #ccc;
          border-radius: 8px;
          font: inherit;
          font-size: 18px;
        }
        .po-search:focus { outline: none; border-color: #111; }
        .po-note { margin: 0 0 10px; color: #555; font-size: 16px; }
        .po-ranges { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 10px; }
        .po-ranges button {
          padding: 9px 16px; border: 1px solid #bbb; border-radius: 999px; background: #fff;
          font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; color: #111;
        }
        .po-ranges button.is-on { background: #111; border-color: #111; color: #fff; }
        .po-src { margin-top: 10px; }
        .po-src__toggle {
          border: 0;
          background: none;
          padding: 6px 0;
          font: inherit;
          font-size: 17px;
          font-weight: 700;
          color: #222;
          cursor: pointer;
        }
        .po-src__list { border: 1px solid #e3e3e3; border-radius: 12px; overflow: hidden; }
        .po-src__row {
          display: grid;
          grid-template-columns: 1fr auto auto;
          gap: 14px;
          padding: 10px 14px;
          font-size: 17px;
          border-top: 1px solid #eee;
        }
        .po-src__row:first-child { border-top: 0; }
        .po-src__row span:nth-child(2) { color: #666; }
        .po-totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
        .po-total {
          display: flex; flex-direction: column; gap: 2px; padding: 12px 14px;
          border: 1px solid #e3e3e3; border-radius: 12px; background: #fafafa;
        }
        .po-total span { font-size: 16px; font-weight: 700; color: #555; }
        .po-total strong { font-size: 28px; line-height: 1.15; }
        .po-total small { font-size: 15px; color: #666; }
        .po-row { border-top: 1px solid #e5e5e5; }
        .po-row__main {
          display: grid;
          grid-template-columns: 1.4fr 1.2fr 1.4fr 0.8fr 1fr 0.7fr 20px;
          gap: 10px;
          align-items: center;
          width: 100%;
          padding: 12px 4px;
          border: 0;
          background: none;
          font: inherit;
          font-size: 16px;
          text-align: left;
          cursor: pointer;
        }
        .po-row__main:hover { background: #f6f6f6; }
        .po-row__name { font-weight: 700; }
        .po-row__when, .po-row__phone { color: #444; }
        .po-row__pay { font-size: 14px; color: #8a5a00; }
        .po-row__pay.is-paid { color: #1b7a3a; }
        .po-row__total { font-weight: 700; text-align: right; }
        .po-row__more { padding: 4px 8px 14px; font-size: 16px; }
        .po-row__id, .po-row__addr { color: #555; font-size: 15px; margin-bottom: 4px; }
        .po-row__more ul { margin: 8px 0; padding-left: 18px; }
        .po-row__btns { display: flex; gap: 10px; }
        .po-row__btns button, .po-more {
          padding: 9px 16px;
          border: 1px solid #111;
          border-radius: 8px;
          background: #fff;
          font: inherit;
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        }
        .po-more { display: block; margin: 14px auto 0; }
        @media (max-width: 760px) {
          .po-row__main { grid-template-columns: 1fr auto 20px; }
          .po-row__phone, .po-row__svc, .po-row__pay { display: none; }
          .po-row__when { grid-column: 1 / 2; font-size: 14px; }
          .po-totals { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
      `}</style>
    </div>
  );
}
