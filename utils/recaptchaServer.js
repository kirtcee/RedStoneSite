// utils/recaptchaServer.js  (server only)
//
// Checks the invisible reCAPTCHA v3 token sent with an order
// (utils/recaptcha.js). Off until RECAPTCHA_SECRET_KEY is set (Vercel).
// Scores run 0.0 (bot) to 1.0 (human); orders scoring under MIN_SCORE are
// refused. If Google can't be reached the order is allowed, so an outage
// on Google's side never stops real customers ordering.
const MIN_SCORE = 0.5;

export async function checkRecaptcha(token, expectedAction = "place_order") {
  const secret = String(process.env.RECAPTCHA_SECRET_KEY || "").trim();
  if (!secret) return { ok: true, skipped: "off" };
  if (!token || typeof token !== "string" || token.length > 4000) return { ok: false, reason: "bot_check_missing" };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }).toString(),
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    const data = await res.json();
    if (!data.success) {
      console.warn("reCAPTCHA rejected the token", data["error-codes"]);
      return { ok: false, reason: "bot_check_failed" };
    }
    if (data.action && data.action !== expectedAction) return { ok: false, reason: "bot_check_failed" };
    if (typeof data.score === "number" && data.score < MIN_SCORE) {
      console.warn("reCAPTCHA low score", data.score);
      return { ok: false, reason: "bot_check_failed", score: data.score };
    }
    return { ok: true, score: data.score };
  } catch (e) {
    console.warn("reCAPTCHA check unavailable, allowing the order", e?.message);
    return { ok: true, skipped: "unreachable" };
  }
}
