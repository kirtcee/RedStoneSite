// utils/attribution.js
//
// "Where did this order come from?" Every website order saves a small
// `source` record (Meta ad, Google ad, flyer, Instagram, Google search...),
// shown as a report in the kitchen's Order History.
//
// How it works:
//   - Ad and campaign links carry tags in the address, e.g.
//       redstonepizza.net/?utm_source=meta&utm_medium=paid&utm_campaign=monday7
//     Meta adds fbclid=... and Google Ads adds gclid=... by themselves.
//     For flyers, QR codes and posters use a short tag: ?src=flyer
//   - captureAttribution() runs on every page load (pages/_app.js) and keeps
//     the tag in this browser for 30 days, so someone who clicks an ad today
//     and orders tomorrow still counts. A paid or tagged visit is never
//     replaced by a plain visit afterwards.
//   - Checkout sends getAttribution() with the order; the server keeps only
//     the known fields (cleanAttribution) on order.source.
//   - sourceLabel() turns it into the report's names.
// The Meta cookies (_fbp, _fbc) ride along so the server can tell Meta about
// the order (utils/adConversions.js). Nothing here is shown to customers.

const KEY = "rs_attr";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FIELDS = ["source", "medium", "campaign", "content", "term", "gclid", "fbclid", "fbc", "fbp", "landing", "referrer"];

const clip = (v, n = 150) => (typeof v === "string" ? v.trim().slice(0, n) : "");

function readCookie(name) {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : "";
  } catch {
    return "";
  }
}

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!v || !v.at || Date.now() - v.at > TTL_MS) return null;
    return v;
  } catch {
    return null;
  }
}

function write(v) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
}

// Runs on every page load. Keeps the newest tagged visit; a visit from
// another site (Google search, Instagram link in bio...) only counts when
// there's no tagged one in the last 30 days.
export function captureAttribution() {
  if (typeof window === "undefined") return;
  let params;
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    return;
  }
  const p = (k) => clip(params.get(k) || "");
  const tagged = {
    source: p("utm_source") || p("src"),
    medium: p("utm_medium"),
    campaign: p("utm_campaign"),
    content: p("utm_content"),
    term: p("utm_term"),
    gclid: p("gclid") || p("gbraid") || p("wbraid"),
    fbclid: p("fbclid"),
  };
  const landing = clip(window.location.pathname, 100);
  let referrer = "";
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    if (r && r.host !== window.location.host) referrer = clip(r.host, 100);
  } catch {}

  const isTagged = Object.values(tagged).some(Boolean);
  const current = read();
  if (isTagged) {
    write({ ...tagged, landing, referrer, at: Date.now() });
    return;
  }
  if (referrer && (!current || (!current.source && !current.gclid && !current.fbclid))) {
    write({ landing, referrer, at: Date.now() });
  }
}

// What checkout sends with the order.
export function getAttribution() {
  if (typeof window === "undefined") return null;
  const v = read() || {};
  const fbp = readCookie("_fbp");
  // _fbc is Meta's click cookie; built from fbclid when the pixel isn't on
  let fbc = readCookie("_fbc");
  if (!fbc && v.fbclid) fbc = `fb.1.${v.at || Date.now()}.${v.fbclid}`;
  const out = { ...v, fbp, fbc };
  delete out.at;
  return Object.values(out).some(Boolean) ? out : null;
}

// Server side: keep only known fields, short strings.
export function cleanAttribution(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const k of FIELDS) {
    const v = clip(raw[k], k === "fbc" || k === "fbp" ? 300 : 150);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

// The report's name for where an order came from.
export function sourceLabel(src) {
  if (!src) return "Direct / unknown";
  const s = String(src.source || "").toLowerCase();
  const m = String(src.medium || "").toLowerCase();
  const paid = /paid|cpc|ppc|ads?$|cpm|social_paid/.test(m);
  if (src.gclid || (/google/.test(s) && paid)) return "Google Ads";
  if (/^(meta|facebook|fb|instagram|ig)$/.test(s)) return paid || !m ? "Meta ads" : "Instagram / Facebook";
  if (src.fbclid) return "Instagram / Facebook";
  if (s) return s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]+/g, " ");
  const r = String(src.referrer || "").toLowerCase();
  if (/google\./.test(r)) return "Google search / Maps";
  if (/instagram|facebook|fb\.|threads/.test(r)) return "Instagram / Facebook";
  if (/tiktok/.test(r)) return "TikTok";
  if (/bing|duckduckgo|yahoo/.test(r)) return "Other search";
  if (r) return r.replace(/^www\./, "");
  return "Direct / unknown";
}
