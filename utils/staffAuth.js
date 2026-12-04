// utils/staffAuth.js  (server only)
// Checks that an API request comes from the kitchen's staff account: the
// kitchen screen sends its Firebase sign-in token with the request.
import { adminAuth } from "./firebaseAdmin";
import { STAFF_EMAIL } from "./kitchenAuth";

export async function verifyStaff(idToken) {
  try {
    const decoded = await adminAuth.verifyIdToken(String(idToken || ""));
    if (decoded.email !== STAFF_EMAIL) return { ok: false, status: 403, reason: "staff_only" };
    return { ok: true };
  } catch {
    return { ok: false, status: 401, reason: "not_signed_in" };
  }
}

export const validOrderId = (id) => typeof id === "string" && !!id && id.length <= 64 && !id.includes("/");
