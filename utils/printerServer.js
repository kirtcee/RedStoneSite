// utils/printerServer.js  (server only)
//
// The Star printer, through Star CloudPRNT: the printer itself checks
// pages/api/cloudprnt.js every few seconds ("anything to print?"), so tickets
// print even when the kitchen tablet is asleep or off.
//   printJobs/{id}       the print queue: { kind: "order" | "test", orderId,
//                        status: queued | sent | done | failed | cancelled,
//                        copy, attempts, createdAt, ... }
//   settings/printer     kitchen Settings: auto-print on/off, which orders, copies
//   settings/printerStatus  what the printer last reported (online, paper...)
// Only the server reads or writes these (Firebase Admin); the kitchen goes
// through pages/api/printer.js.
import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebaseAdmin";

export const PRINTER_DEFAULTS = {
  autoPrint: true, // print a ticket when an order is accepted
  carryout: true,
  delivery: true,
  copies: 1, // 1 to 3
};
export const MAX_COPIES = 3;
export const MAX_ATTEMPTS = 3;

export function cleanPrinterSettings(raw = {}) {
  const copies = Math.round(Number(raw.copies));
  return {
    autoPrint: raw.autoPrint !== undefined ? !!raw.autoPrint : PRINTER_DEFAULTS.autoPrint,
    carryout: raw.carryout !== undefined ? !!raw.carryout : PRINTER_DEFAULTS.carryout,
    delivery: raw.delivery !== undefined ? !!raw.delivery : PRINTER_DEFAULTS.delivery,
    copies: copies >= 1 && copies <= MAX_COPIES ? copies : PRINTER_DEFAULTS.copies,
  };
}

export async function getPrinterSettings() {
  const snap = await adminDb.collection("settings").doc("printer").get();
  return cleanPrinterSettings(snap.exists ? snap.data() : {});
}

// The secret in the printer's address (?key=...). Worked out from the
// server's own Firebase key, so there's nothing extra to set up, and it
// stays the same across deploys.
export function printerKey() {
  const secret = String(process.env.FIREBASE_ADMIN_PRIVATE_KEY || "");
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update("red-stone-cloudprnt-v1").digest("hex").slice(0, 32);
}
export function keyMatches(given) {
  const want = printerKey();
  if (!want || typeof given !== "string" || given.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want));
}

export function siteOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0];
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0];
  return `${proto}://${host}`;
}

// Put tickets in the queue. kind "order" needs orderId.
// onceKey: tickets with the same key are only ever queued once (the jobs get
// fixed names, and creating a name that exists fails), e.g. the automatic
// ticket for an accepted order. Without it, every call queues new tickets
// (test prints, "Print again").
// label: a line printed under the header (e.g. "UPDATED ORDER").
export async function enqueuePrint({ kind = "order", orderId = null, copies = 1, reason = "manual", onceKey = null, label = null }) {
  const n = Math.min(MAX_COPIES, Math.max(1, Number(copies) || 1));
  const batch = adminDb.batch();
  for (let i = 0; i < n; i++) {
    const ref = onceKey ? adminDb.collection("printJobs").doc(`${onceKey}-${i + 1}`) : adminDb.collection("printJobs").doc();
    batch[onceKey ? "create" : "set"](ref, {
      kind,
      orderId,
      reason,
      copy: [label, n > 1 ? `Copy ${i + 1} of ${n}` : null].filter(Boolean).join(", ") || null,
      status: "queued",
      attempts: 0,
      createdAt: FieldValue.serverTimestamp(),
      createdMs: Date.now() + i / 100, // keeps copies together and in order
    });
  }
  try {
    await batch.commit();
  } catch (e) {
    // already queued once (Firestore "already exists" = code 6): not again
    if (onceKey && (e?.code === 6 || /already exists/i.test(String(e?.message)))) return 0;
    throw e;
  }
  return n;
}

// A fresh ticket after the kitchen edits an order that already printed
// (pages/api/editOrder.js), marked so the old one can be binned. Same
// auto-print settings as Accept. Never throws.
export async function printEditedOrder(order, orderId) {
  try {
    const s = await getPrinterSettings();
    if (!s.autoPrint) return 0;
    const isDelivery = order?.serviceMethod === "Delivery";
    if (isDelivery ? !s.delivery : !s.carryout) return 0;
    return await enqueuePrint({ kind: "order", orderId, copies: 1, reason: "edited", label: "UPDATED ORDER: replaces the last ticket" });
  } catch (e) {
    console.error("printEditedOrder failed", orderId, e?.message);
    return 0;
  }
}

// Called when an order is accepted (pages/api/acceptOrder.js). Never throws:
// a printer problem must never stop an order being accepted.
export async function autoPrintOnAccept(order, orderId) {
  try {
    const s = await getPrinterSettings();
    if (!s.autoPrint) return 0;
    const isDelivery = order?.serviceMethod === "Delivery";
    if (isDelivery ? !s.delivery : !s.carryout) return 0;
    return await enqueuePrint({ kind: "order", orderId, copies: s.copies, reason: "accepted", onceKey: `accepted-${orderId}` });
  } catch (e) {
    console.error("autoPrintOnAccept failed", orderId, e?.message);
    return 0;
  }
}
