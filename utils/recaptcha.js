// utils/recaptcha.js  (browser)
//
// Invisible bot check (Google reCAPTCHA v3) for placing orders. No puzzle:
// Google scores the visit in the background, the token goes with the order,
// and the server checks it (utils/recaptchaServer.js). Off until
// NEXT_PUBLIC_RECAPTCHA_SITE_KEY is set. The script only loads on checkout.
export const RECAPTCHA_SITE_KEY = String(process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "").trim();

let loading = null;
export function loadRecaptcha() {
  if (!RECAPTCHA_SITE_KEY || typeof window === "undefined") return Promise.resolve(null);
  if (window.grecaptcha?.execute) return Promise.resolve(window.grecaptcha);
  if (!loading) {
    loading = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(RECAPTCHA_SITE_KEY)}`;
      s.async = true;
      s.onload = () => window.grecaptcha.ready(() => resolve(window.grecaptcha));
      s.onerror = () => {
        loading = null;
        resolve(null);
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// A fresh token for this order (tokens expire after 2 minutes, so get one
// right before sending). null if it's off or Google can't be reached; the
// server then decides (it only blocks when it's switched on).
export async function recaptchaToken(action = "place_order") {
  try {
    const g = await loadRecaptcha();
    if (!g) return null;
    return await g.execute(RECAPTCHA_SITE_KEY, { action });
  } catch {
    return null;
  }
}
