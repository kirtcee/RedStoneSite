// utils/adConversions.js (server only)
//
// Tells Meta about each new website order straight from our server (the
// "Conversions API"), so orders still count when a browser blocks the Meta
// Pixel (ad blockers, iPhone privacy settings). The browser's Pixel sends
// the same Purchase with the same event id (the order id), so Meta counts it
// once.
//
// Off until both are set in Vercel:
//   NEXT_PUBLIC_META_PIXEL_ID   the Pixel's id (not secret)
//   META_CAPI_TOKEN             the Conversions API access token (SECRET,
//                               Sensitive in Vercel, never in the code)
// Optional while testing: META_TEST_EVENT_CODE (from Events Manager > Test
// events) makes events show up there instead of counting.
//
// Email, phone and names are hashed (SHA-256) before they leave the server,
// as Meta requires; Meta matches the hashes to its users but can't read them.
// Never throws and gives up after a few seconds, so an order is never held up.
import crypto from "crypto";

const GRAPH = "https://graph.facebook.com/v21.0";
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://redstonepizza.net").replace(/\/+$/, "");

const sha = (v) => (v ? crypto.createHash("sha256").update(String(v).trim().toLowerCase()).digest("hex") : null);
function phoneDigits(p) {
  const d = String(p || "").replace(/\D/g, "");
  if (!d) return null;
  return d.length === 10 ? `1${d}` : d; // Canada / US numbers get the country code
}

// What the browser told us at checkout, for matching: IP and browser name.
export function clientInfo(req) {
  const fwd = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  return {
    ip: (fwd || req?.socket?.remoteAddress || "").slice(0, 64) || null,
    ua: String(req?.headers?.["user-agent"] || "").slice(0, 400) || null,
  };
}

export async function sendPurchaseConversion({ orderId, order, client = {} }) {
  const pixel = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || "").trim();
  const token = String(process.env.META_CAPI_TOKEN || "").trim();
  if (!pixel || !token || !orderId || !order) return { sent: false, reason: "off" };

  const c = order.contact || {};
  const src = order.source || {};
  const user = {
    em: c.email ? [sha(c.email)] : undefined,
    ph: phoneDigits(c.phone) ? [sha(phoneDigits(c.phone))] : undefined,
    fn: c.firstName ? [sha(c.firstName)] : undefined,
    ln: c.lastName ? [sha(c.lastName)] : undefined,
    country: [sha("ca")],
    external_id: order.uid ? [sha(order.uid)] : undefined,
    client_ip_address: client.ip || undefined,
    client_user_agent: client.ua || undefined,
    fbc: src.fbc || undefined,
    fbp: src.fbp || undefined,
  };
  const event = {
    event_name: "Purchase",
    event_time: Math.floor(Date.now() / 1000),
    event_id: orderId, // same id as the browser Pixel's Purchase
    action_source: "website",
    event_source_url: `${SITE_URL}/checkout`,
    user_data: user,
    custom_data: {
      currency: "CAD",
      value: Math.round(Number(order.totalCents) || 0) / 100,
      order_id: orderId,
      num_items: (order.items || []).reduce((n, it) => n + (Number(it.qty) || 1), 0),
    },
  };
  const body = { data: [event] };
  const test = String(process.env.META_TEST_EVENT_CODE || "").trim();
  if (test) body.test_event_code = test;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`${GRAPH}/${encodeURIComponent(pixel)}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn("Meta Conversions API refused the order", res.status, text.slice(0, 300));
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    console.warn("Meta Conversions API not reached", e?.name || e?.message);
    return { sent: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}
