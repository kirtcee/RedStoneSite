// components/AdTracking.js
//
// Meta Pixel and Google Ads tag for the customer pages, so ads can see which
// clicks turn into orders. Each switches on only when its id is set in
// Vercel (off otherwise, nothing loads):
//   NEXT_PUBLIC_META_PIXEL_ID              e.g. 1234567890123456
//   NEXT_PUBLIC_GOOGLE_ADS_ID              e.g. AW-1234567890
//   NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL  the "Purchase" conversion's label
// Never on the staff pages (kitchen, stats).
//
// Events sent: page views, AddToCart, InitiateCheckout, Purchase (with the
// order id, which the server's Conversions API also uses, so Meta counts it
// once: utils/adConversions.js). Google gets the customer's email and phone
// for "enhanced conversions"; Google's tag hashes them before sending.
import { useEffect } from "react";
import Script from "next/script";
import { useRouter } from "next/router";

const META_ID = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || "").trim();
const GADS_ID = String(process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || "").trim();
const GADS_PURCHASE = String(process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL || "").trim();

export const isStaffPath = (p = "") => /^\/(kitchen|stats)/.test(p);
const on = () => typeof window !== "undefined" && !isStaffPath(window.location.pathname);
const fbq = (...a) => {
  try {
    if (on() && typeof window.fbq === "function") window.fbq(...a);
  } catch {}
};
const gtag = (...a) => {
  try {
    if (on() && typeof window.gtag === "function") window.gtag(...a);
  } catch {}
};
const dollars = (cents) => Math.round(Number(cents) || 0) / 100;

export function trackAddToCart(cents, name) {
  fbq("track", "AddToCart", { value: dollars(cents), currency: "CAD", content_name: name || undefined });
  gtag("event", "add_to_cart", { value: dollars(cents), currency: "CAD" });
}

export function trackInitiateCheckout(cents, count) {
  fbq("track", "InitiateCheckout", { value: dollars(cents), currency: "CAD", num_items: count });
  gtag("event", "begin_checkout", { value: dollars(cents), currency: "CAD" });
}

// Once per order per browser (the confirmation page can be reopened).
export function trackPurchase(orderId, order) {
  if (!orderId || !order || !on()) return;
  const key = `rs_tracked_${orderId}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {}
  const value = dollars(order.totalCents);
  fbq("track", "Purchase", { value, currency: "CAD", content_type: "product" }, { eventID: orderId });
  if (GADS_ID && GADS_PURCHASE) {
    const c = order.contact || {};
    const digits = String(c.phone || "").replace(/\D/g, "");
    const phone = digits.length === 10 ? `+1${digits}` : digits ? `+${digits}` : undefined;
    gtag("set", "user_data", { email: c.email || undefined, phone_number: phone });
    gtag("event", "conversion", { send_to: `${GADS_ID}/${GADS_PURCHASE}`, value, currency: "CAD", transaction_id: orderId });
  }
}

export default function AdTracking() {
  const router = useRouter();
  const staff = isStaffPath(router.pathname);

  // page views when moving between pages without a full reload
  useEffect(() => {
    if (staff) return undefined;
    const onRoute = (url) => {
      fbq("track", "PageView");
      if (GADS_ID) gtag("event", "page_view", { page_path: url, send_to: GADS_ID });
    };
    router.events.on("routeChangeComplete", onRoute);
    return () => router.events.off("routeChangeComplete", onRoute);
  }, [router.events, staff]);

  if (staff || (!META_ID && !GADS_ID)) return null;
  return (
    <>
      {META_ID && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init', ${JSON.stringify(META_ID)});
fbq('track', 'PageView');`}
        </Script>
      )}
      {GADS_ID && (
        <>
          <Script id="gtag-src" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GADS_ID)}`} />
          <Script id="gtag-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', ${JSON.stringify(GADS_ID)}, { allow_enhanced_conversions: true });`}
          </Script>
        </>
      )}
    </>
  );
}
