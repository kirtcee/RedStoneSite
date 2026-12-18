// utils/deliveryQuote.js
//
// SERVER-ONLY. Works out a delivery fee from the drive time between the
// store and an address, using Google's Routes API with the server key
// GOOGLE_MAPS_SERVER_KEY (Vercel env vars / .env.local; Routes API enabled).
// The browser's Maps key can't be used here: it's locked to the website.
//
// Drive time is calculated WITHOUT live traffic, so the same address always
// gets the same price. The fee table lives in utils/orderRules.js.
import { STORE_ADDRESS, deliveryFeeForMinutes } from "./orderRules";

const cache = new Map(); // address text -> quote (per server instance)
const CACHE_MS = 24 * 60 * 60 * 1000;

// One line of text for an address object from the delivery form.
export function addressText(addr) {
  if (!addr || typeof addr !== "object") return "";
  const clean = (v) => String(v || "").trim().slice(0, 120);
  // "3EAST 37TH ST" -> "3 EAST 37TH ST": a house number typed against the
  // street name makes Google guess somewhere else on the street (a real
  // order got 10 min / 5.6 km for a 3 min drive). Unit letters like "12A"
  // or "45B" are left alone (only 3+ letters are split off).
  const street = clean(addr.street).replace(/^(\d+)([A-Za-z]{3,})\b/, "$1 $2");
  const parts = [street, clean(addr.city), [clean(addr.province), clean(addr.postal)].filter(Boolean).join(" ")];
  if (!clean(addr.street) || !clean(addr.city)) return "";
  return `${parts.filter(Boolean).join(", ")}, Canada`;
}

// A Canadian postal code ("L8V4A7" / "l8v 4a7") as "L8V 4A7", or "".
export function cleanPostal(p) {
  const m = String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").match(/^([A-Z]\d[A-Z])(\d[A-Z]\d)$/);
  return m ? `${m[1]} ${m[2]}` : "";
}

// Straight-line km between two { latitude, longitude } points.
function kmBetween(a, b) {
  if (!a || !b) return null;
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.latitude - a.latitude);
  const dLng = r(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// One drive from the store to `destination` (address text):
// { ok, seconds, meters, end: { latitude, longitude } } or { ok: false, reason }.
async function routeTo(destination, key) {
  let data;
  try {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.legs.endLocation",
      },
      body: JSON.stringify({
        origin: { address: STORE_ADDRESS },
        destination: { address: destination },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        regionCode: "CA",
      }),
    });
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("quoteDelivery: Google refused", res.status, data?.error?.status, data?.error?.message);
      return { ok: false, reason: `google_${data?.error?.status || res.status}` };
    }
  } catch (e) {
    console.error("quoteDelivery: request failed", e);
    return { ok: false, reason: "network" };
  }
  const route = data?.routes?.[0];
  const seconds = parseInt(String(route?.duration || "").replace("s", ""), 10);
  if (!route || !Number.isFinite(seconds)) return { ok: false, reason: "no_route" };
  const legs = route.legs || [];
  return {
    ok: true,
    seconds,
    meters: Number(route.distanceMeters) || 0,
    end: legs[legs.length - 1]?.endLocation?.latLng || null,
  };
}

// Where the street address and the postal code may land apart before we
// stop trusting the street (a postal code is about one block in a city).
const MISMATCH_KM = 1;

// Resolves { ok: true, minutes, km, feeCents, tooFar, check? } or { ok: false, reason }.
// feeCents is null when tooFar (over the online delivery limit).
//
// Double check: Google turns address text into a spot on the map and,
// when it can't read the street (a typo, "3EAST 37TH ST"), it guesses
// instead of failing. So the postal code is routed too. If the two end up
// more than MISMATCH_KM apart, the fee is based on the postal code and
// `check` is set so the kitchen confirms the address with the customer.
export async function quoteDelivery(addr) {
  const destination = addressText(addr);
  if (!destination) return { ok: false, reason: "bad_address" };

  const key = String(process.env.GOOGLE_MAPS_SERVER_KEY || "").replace(/^[\s"']+|[\s"']+$/g, "");
  if (!key) return { ok: false, reason: "not_configured" };

  const cacheKey = destination.toLowerCase();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.quote;

  const postal = cleanPostal(addr?.postal);
  const [full, byPostal] = await Promise.all([
    routeTo(destination, key),
    postal ? routeTo(`${postal}, ON, Canada`, key) : Promise.resolve(null),
  ]);

  let use = full;
  let check = null;
  if (full.ok && byPostal?.ok) {
    const apart = kmBetween(full.end, byPostal.end);
    if (apart != null && apart > MISMATCH_KM) {
      // Usually trust the postal code (Google misreads streets). But if only
      // one of the two is in our delivery area, use that one: a postal code
      // from another city (a typo, or a mistake) shouldn't block a real
      // address here, and the customer is asked to check either way.
      const inRange = (r) => deliveryFeeForMinutes(Math.max(1, Math.ceil(r.seconds / 60))) != null;
      use = !inRange(byPostal) && inRange(full) ? full : byPostal;
      check = "street_postal_mismatch";
      console.warn("quoteDelivery: street and postal code disagree", { destination, apartKm: Math.round(apart * 10) / 10 });
    }
  } else if (!full.ok && byPostal?.ok) {
    use = byPostal;
    check = "street_not_found";
  }
  if (!use.ok) return { ok: false, reason: use.reason };

  const minutes = Math.max(1, Math.ceil(use.seconds / 60));
  const feeCents = deliveryFeeForMinutes(minutes);
  const quote = {
    ok: true,
    minutes,
    km: Math.round(use.meters / 100) / 10,
    feeCents,
    tooFar: feeCents == null,
    ...(check ? { check } : {}),
  };
  // only cache a full answer (a failed postal lookup gets another try)
  if (!postal || byPostal?.ok) {
    cache.set(cacheKey, { at: Date.now(), quote });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
  }
  return quote;
}
