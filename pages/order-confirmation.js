// pages/order-confirmation.js
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import Link from "next/link";
import { db } from "../utils/firebaseConfig";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { useCart } from "../components/CartSystem";
import { finalizeCardPayment } from "../utils/saveOrder";
import { formatMoney, priceLineItem } from "../components/Pricing";
import { comboItemLabel } from "../utils/comboCatalog";
import { getNameAndSubtitle, orderRef, formatScheduleText } from "../utils/orderText";
import { STORE_PHONE } from "../utils/orderRules";
import { trackPurchase } from "../components/AdTracking";

const PHONE = STORE_PHONE || "905-385-9888";
const SLOW_CONFIRM_MS = 2 * 60000; // after this, "the store hasn't confirmed yet" + phone number

export default function OrderConfirmation() {
  const router = useRouter();
  const { orderId } = router.query;
  // Card (Pay Now) orders arrive with card=1. Stripe adds payment_intent /
  // redirect_status when the customer comes back from their bank's page.
  const isCardFlow = router.query.card === "1" || !!router.query.payment_intent;
  const cart = useCart();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paymentState, setPaymentState] = useState(null); // null | "processing" | "failed"

  useEffect(() => {
    // router.query isn't populated until the router finishes hydrating —
    // wait for that before deciding there's no orderId, so a real id in the
    // URL doesn't get mistaken for "not found" during that gap.
    if (!router.isReady) return;

    // Firestore doc IDs can't contain "/" and can't be "." or ".." — a URL
    // with anything else in orderId is never going to match a real order,
    // so treat it as "not found" immediately rather than issuing a lookup.
    const isPlausibleId =
      typeof orderId === "string" &&
      orderId.length > 0 &&
      orderId.length <= 1500 &&
      !orderId.includes("/") &&
      orderId !== "." &&
      orderId !== "..";

    if (!orderId || !isPlausibleId) {
      setOrder(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    let cancelled = false;
    const timeout = setTimeout(() => {
      if (!cancelled) {
        cancelled = true;
        setOrder(null);
        setLoading(false);
      }
    }, 15000);

    const fetchOrder = async () => {
      try {
        const docRef = doc(db, "orders", orderId);
        let docSnap = await getDoc(docRef);

        // A card order only becomes a real order once Stripe confirms the
        // payment. If it isn't there yet, ask the server to check (a few
        // tries, in case the bank is a moment behind).
        if (!docSnap.exists() && isCardFlow) {
          for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
            const status = await finalizeCardPayment(orderId);
            if (status === "paid") {
              docSnap = await getDoc(docRef);
              if (docSnap.exists()) break;
            } else if (status === "unpaid" || status === "not_found") {
              if (!cancelled) setPaymentState(status === "unpaid" ? "failed" : null);
              break;
            } else if (status === "processing" && attempt === 3) {
              if (!cancelled) setPaymentState("processing");
            }
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
        if (cancelled) return;
        setOrder(docSnap.exists() ? docSnap.data() : null);

        // Came back from a bank page: the cart is only cleared once it's paid.
        if (docSnap.exists() && isCardFlow) {
          try {
            if (sessionStorage.getItem("rs_card_order") === orderId) {
              sessionStorage.removeItem("rs_card_order");
              cart?.clearCart?.();
            }
          } catch {}
        }
      } catch (error) {
        console.error("Error fetching order:", error);
        if (!cancelled) setOrder(null);
      } finally {
        if (!cancelled) {
          cancelled = true;
          clearTimeout(timeout);
          setLoading(false);
        }
      }
    };

    fetchOrder();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, orderId]);

  // Ad platforms: this order was placed (once per order, components/AdTracking.js)
  useEffect(() => {
    if (order && typeof orderId === "string" && !order.cancelled) trackPurchase(orderId, order);
  }, [order, orderId]);

  // Live updates: once the order has loaded, follow it so the page switches
  // from "waiting for the store" to "confirmed" (and shows time changes or a
  // cancel) without a refresh.
  const haveOrder = !!order;
  useEffect(() => {
    if (!haveOrder || typeof orderId !== "string") return undefined;
    return onSnapshot(
      doc(db, "orders", orderId),
      (snap) => {
        if (snap.exists()) setOrder(snap.data());
      },
      (err) => console.error("order updates stopped:", err)
    );
  }, [haveOrder, orderId]);

  // ticks while waiting, for the "hasn't confirmed yet" note
  const [now, setNow] = useState(() => Date.now());
  const waiting = haveOrder && !order.acceptedAt && !order.cancelled;
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, [waiting]);

  if (loading) {
    return (
      <main className="container ph-no-capture" style={{ paddingTop: "32px", paddingBottom: "32px" }}>
        <p>Loading your order...</p>
      </main>
    );
  }

  if (!order && paymentState === "processing") {
    return (
      <main className="container ph-no-capture" style={{ paddingTop: "32px", paddingBottom: "32px" }}>
        <div style={{ background: "var(--menu-box-bg)", border: "1px solid var(--menu-box-border)", borderRadius: ".1875rem", padding: 24, textAlign: "center", color: "var(--text-brown)" }}>
          <p>Your payment is still being confirmed by your bank. This page will show your order once it goes through. You can refresh in a minute, or call the store if it doesn't appear.</p>
        </div>
      </main>
    );
  }

  if (!order && paymentState === "failed") {
    return (
      <main className="container ph-no-capture" style={{ paddingTop: "32px", paddingBottom: "32px" }}>
        <div style={{ background: "var(--menu-box-bg)", border: "1px solid var(--menu-box-border)", borderRadius: ".1875rem", padding: 24, textAlign: "center", color: "var(--text-brown)" }}>
          <p>Your payment didn't go through, so your order wasn't placed and you haven't been charged.</p>
          <Link href="/checkout" className="rs-pill-btn" style={{ display: "inline-block", width: "auto", marginTop: 8 }}>
            Back to Checkout
          </Link>
        </div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="container ph-no-capture" style={{ paddingTop: "32px", paddingBottom: "32px" }}>
        <div style={{ background: "var(--menu-box-bg)", border: "1px solid var(--menu-box-border)", borderRadius: ".1875rem", padding: 24, textAlign: "center", color: "var(--text-brown)" }}>
          <p>Order not found. Please call the store.</p>
          <Link href="/menu" style={{ color: "var(--text-brown)", fontWeight: 700, textDecoration: "underline" }}>
            Back to menu
          </Link>
        </div>
      </main>
    );
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const accepted = !!order.acceptedAt;
  const isDelivery = order.serviceMethod === "Delivery";
  const placedMs = order.createdAt?.toDate ? order.createdAt.toDate().getTime() : now;
  const slowConfirm = waiting && now - placedMs > SLOW_CONFIRM_MS;
  const timeMoved =
    accepted && order.confirmedPickupMs && order.pickupTime?.toMillis && order.pickupTime.toMillis() !== order.confirmedPickupMs;
  const pickupTime = order.pickupTime?.toDate
    ? order.pickupTime.toDate().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" })
    : null;
  const fees = order.fees || {};

  const sectionHeader = (title) => (
    <div style={{ background: "#000", color: "white", padding: "0.6rem 0.9rem", fontWeight: 900, textTransform: "uppercase", letterSpacing: ".3px", fontFamily: "var(--font-heading, Oswald, sans-serif)" }}>
      {title}
    </div>
  );

  return (
    <main className="container" style={{ paddingTop: "16px", paddingBottom: "32px" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <h1 className="page-title" style={{ margin: "0 0 4px", textTransform: "uppercase" }}>
          {order.cancelled ? "Order Cancelled" : accepted ? "Order Confirmed" : "Order Placed"}
        </h1>
        {order.cancelled && (
          <p style={{ fontWeight: 700, margin: "0 0 12px", color: "var(--text-brown)" }}>
            This order was cancelled.{" "}
            {order.refundCents ? `${formatMoney(order.refundCents)} was refunded to your card.` : "You haven't been charged."}
          </p>
        )}
        {!order.cancelled && (
          <p style={{ color: "#289c52", fontWeight: 700, margin: "0 0 16px" }}>
            Thank you for ordering from Red Stone Pizza!
          </p>
        )}
        {waiting && (
          <div className="oc-status oc-status--waiting" role="status">
            <div className="oc-status__title">
              <span className="oc-dots" aria-hidden="true"><i /><i /><i /></span>
              Waiting for the store to confirm
            </div>
            <div className="oc-status__body">
              {"This page will update as soon as the store accepts your order and sets your " +
                (isDelivery ? "delivery time." : "pickup time.")}
              {order.cardStatus === "held" && "\nYour card won't be charged until the store accepts your order."}
              {slowConfirm && `\nThe store hasn't confirmed yet. If you don't hear back soon, please call us at ${PHONE}.`}
            </div>
          </div>
        )}
        {accepted && !order.cancelled && pickupTime && (
          <div className="oc-status oc-status--confirmed" role="status">
            <div className="oc-status__title">
              {/* kitchen steps: ready (readyAt), then picked up / out for delivery (completed) */}
              {isDelivery
                ? order.completed
                  ? "Out for delivery"
                  : `Estimated delivery: ${pickupTime}`
                : order.completed
                ? "Picked up"
                : order.readyAt
                ? "Ready for pickup now"
                : `Pickup time: ${pickupTime}`}
            </div>
            <div className="oc-status__body">
              {isDelivery && order.completed
                ? `Your order is on its way. Estimated arrival: ${pickupTime}.`
                : !isDelivery && order.completed
                ? "Enjoy your meal!"
                : !isDelivery && order.readyAt
                ? "Your order is ready. Come on in!"
                : timeMoved
                ? "The store updated your time."
                : isDelivery
                ? "Delivery times are estimates and can change with traffic and weather."
                : "The store has accepted your order and will have it ready by then."}
            </div>
          </div>
        )}
        <div style={{ marginBottom: 16, color: "var(--text-brown)" }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--fs-xl)", textTransform: "uppercase", color: "#8b1a1a" }}>
            Order #{orderRef(orderId)}
          </div>
          {order.emailStatus === "sent" && order.contact?.email && (
            <div style={{ marginTop: 4 }}>
              We've emailed your confirmation and receipt to <strong>{order.contact.email}</strong>.
            </div>
          )}
        </div>

        <div style={{ marginBottom: 16, padding: 0, overflow: "hidden", background: "var(--menu-box-bg)", border: "1px solid var(--menu-box-border)", borderRadius: ".1875rem" }}>
          {sectionHeader("Order Details")}
          <div style={{ padding: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ color: "#666" }}>Name:</div>
              <div style={{ fontWeight: 700 }}>{order.contact?.name || "Not provided"}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ color: "#666" }}>Phone:</div>
              <div style={{ fontWeight: 700 }}>{order.contact?.phone || "Not provided"}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ color: "#666" }}>Service Method:</div>
              <div style={{ fontWeight: 700 }}>{order.serviceMethod || "Not provided"}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ color: "#666" }}>Location:</div>
              <div style={{ fontWeight: 700, textAlign: "right" }}>{order.location || "Not provided"}</div>
            </div>
            {order.orderTiming === "later" && order.schedule?.date && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <div style={{ color: "#666" }}>Scheduled For:</div>
                <div style={{ fontWeight: 700 }}>
                  {formatScheduleText(order.schedule.date, order.schedule.time) || `${order.schedule.date} ${order.schedule.time}`}
                </div>
              </div>
            )}
            {accepted && pickupTime && order.orderTiming !== "later" && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <div style={{ color: "#666" }}>{isDelivery ? "Estimated Delivery:" : "Pickup Time:"}</div>
                <div style={{ fontWeight: 700 }}>{pickupTime}</div>
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: 0, overflow: "hidden", background: "var(--menu-box-bg)", border: "1px solid var(--menu-box-border)", borderRadius: ".1875rem" }}>
          {sectionHeader("Items")}
          <div style={{ padding: "0.75rem" }}>
            {items.map((it, i) => {
              const { name, subtitle } = getNameAndSubtitle(it);
              // Price the server charged (coupons included); older orders
              // didn't store it, so fall back to the normal price.
              const lineCents = Number.isFinite(it.lineCents) ? it.lineCents : priceLineItem(it);
              const isCombo = it.type === "combo" && it.meta?.items;
              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "8px 0",
                    borderBottom: "1px solid var(--menu-box-border)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>
                      {name} <span style={{ fontWeight: 400, color: "#777" }}>× {it.qty || 1}</span>
                    </div>
                    {isCombo ? (
                      <div style={{ marginTop: 3, display: "flex", flexDirection: "column", gap: 3 }}>
                        {Object.entries(it.meta.items).map(([key, child]) => (
                          <div key={key} style={{ display: "flex", gap: 6, fontSize: "var(--fs-sm)", color: "#555" }}>
                            <span style={{ fontWeight: 700, color: "#333", flex: "0 0 auto" }}>
                              {comboItemLabel(key)}:
                            </span>
                            <span style={{ whiteSpace: "pre-line" }}>{child?.summary || "Not customized yet"}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: "var(--fs-sm)", color: "#555", whiteSpace: "pre-line" }}>{subtitle}</div>
                    )}
                    {it.note && (
                      <div style={{ fontSize: "var(--fs-sm)", color: "#555", fontStyle: "italic", overflowWrap: "anywhere" }}>
                        Note: {it.note}
                      </div>
                    )}
                  </div>
                  <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{formatMoney(lineCents)}</div>
                </div>
              );
            })}

            {order.orderNote && (
              <div style={{ marginTop: 10, fontSize: "var(--fs-sm)", color: "#555", overflowWrap: "anywhere" }}>
                <strong style={{ color: "#000" }}>Order note:</strong> {order.orderNote}
              </div>
            )}
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--menu-box-border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <div>Food &amp; Beverage:</div>
                <div style={{ fontWeight: 700 }}>{formatMoney(order.subtotalCents || 0)}</div>
              </div>
              {order.serviceMethod === "Delivery" && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <div>Delivery:</div>
                  <div style={{ fontWeight: 700 }}>{formatMoney(fees.deliveryCents || 0)}</div>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <div>Taxes:</div>
                <div style={{ fontWeight: 700 }}>{formatMoney(fees.taxCents || 0)}</div>
              </div>
              {fees.tipCents > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <div>Driver Tip:</div>
                  <div style={{ fontWeight: 700 }}>{formatMoney(fees.tipCents)}</div>
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontWeight: 900,
                  fontSize: 18,
                }}
              >
                <div>Order Total:</div>
                <div>{formatMoney(order.totalCents || 0)}</div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ textAlign: "center", marginTop: 20 }}>
          <Link href="/menu" style={{ color: "var(--text-brown)", textDecoration: "underline", fontWeight: 700 }}>
            Order Something Else
          </Link>
        </div>
      </div>
      <style jsx>{`
        .oc-status {
          margin: 0 0 16px;
          padding: 14px 16px;
          border-radius: 0.1875rem;
          border: 2px solid;
        }
        .oc-status--waiting { background: #fff8e6; border-color: #e0b44c; color: #5a3d00; }
        .oc-status--confirmed { background: #eaf6ee; border-color: #289c52; color: #17532d; }
        .oc-status__title {
          display: flex;
          align-items: center;
          gap: 10px;
          font-family: var(--font-display);
          font-size: var(--fs-lg);
          text-transform: uppercase;
          line-height: 1.15;
        }
        .oc-status__body {
          margin-top: 6px;
          font-size: var(--fs-base);
          font-weight: var(--w-medium);
          white-space: pre-line;
        }
        .oc-dots { display: inline-flex; gap: 4px; flex: 0 0 auto; }
        .oc-dots i {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: currentColor;
          animation: oc-dot 1.2s ease-in-out infinite;
        }
        .oc-dots i:nth-child(2) { animation-delay: 0.2s; }
        .oc-dots i:nth-child(3) { animation-delay: 0.4s; }
        @keyframes oc-dot {
          0%, 80%, 100% { opacity: 0.25; transform: scale(0.8); }
          40% { opacity: 1; transform: scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .oc-dots i { animation: none; opacity: 0.7; }
        }
      `}</style>
    </main>
  );
}
