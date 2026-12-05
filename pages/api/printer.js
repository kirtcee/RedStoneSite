// pages/api/printer.js
//
// Kitchen Settings > Printer, and the Print buttons (staff only).
// POST { idToken, action, ... }:
//   status       printer status, settings, setup address, what's waiting
//   save         { settings }  auto-print on/off, carryout/delivery, copies
//   test         print a test ticket
//   print        { orderId }   print one order's ticket now
//   retryFailed  print again the tickets that gave up (last 3 hours)
//   clearQueue   cancel tickets that haven't printed yet
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { verifyStaff, validOrderId } from "../../utils/staffAuth";
import {
  getPrinterSettings,
  cleanPrinterSettings,
  enqueuePrint,
  printerKey,
  siteOrigin,
} from "../../utils/printerServer";

const ONLINE_MS = 60000; // the printer checks in every few seconds; a minute without = offline

const reject = (res, status, reason) => res.status(status).json({ ok: false, reason });

const FAILED_WINDOW_MS = 3 * 3600000; // tickets that gave up in the last 3 hours

async function recentFailed() {
  const snap = await adminDb.collection("printJobs").where("status", "==", "failed").limit(50).get();
  const since = Date.now() - FAILED_WINDOW_MS;
  return snap.docs.filter((d) => (d.data().createdMs || 0) > since);
}

async function waiting() {
  const snap = await adminDb.collection("printJobs").where("status", "in", ["queued", "sent"]).limit(50).get();
  return snap.size;
}

async function handle(req, res) {
  if (req.method !== "POST") return reject(res, 405, "method_not_allowed");
  const setup = adminSetupProblem();
  if (setup) return reject(res, 500, setup);
  const { idToken, action } = req.body || {};
  const staff = await verifyStaff(idToken);
  if (!staff.ok) return reject(res, staff.status, staff.reason);

  if (action === "status") {
    const [settings, statusSnap, queued, logSnap, failed] = await Promise.all([
      getPrinterSettings(),
      adminDb.collection("settings").doc("printerStatus").get(),
      waiting(),
      adminDb.collection("settings").doc("printerLog").get(),
      recentFailed(),
    ]);
    const st = statusSnap.exists ? statusSnap.data() : null;
    const key = printerKey();
    return res.status(200).json({
      ok: true,
      settings,
      printer: st
        ? {
            everSeen: true,
            online: Date.now() - (st.lastSeenMs || 0) < ONLINE_MS,
            lastSeenMs: st.lastSeenMs || null,
            statusCode: st.statusCode || null,
            problem: st.statusCode && !String(st.statusCode).startsWith("2") ? st.statusCode : null,
          }
        : { everSeen: false, online: false },
      queued,
      failed: failed.length,
      activity: logSnap.exists && Array.isArray(logSnap.data().events) ? logSnap.data().events.slice(0, 15) : [],
      setupUrl: key ? `${siteOrigin(req)}/api/cloudprnt?key=${key}` : null,
    });
  }

  if (action === "save") {
    const settings = cleanPrinterSettings(req.body.settings || {});
    await adminDb.collection("settings").doc("printer").set(settings);
    return res.status(200).json({ ok: true, settings });
  }

  if (action === "test") {
    await enqueuePrint({ kind: "test", reason: "test" });
    return res.status(200).json({ ok: true });
  }

  if (action === "print") {
    const { orderId } = req.body;
    if (!validOrderId(orderId)) return reject(res, 400, "bad_order_id");
    const o = await adminDb.collection("orders").doc(orderId).get();
    if (!o.exists) return reject(res, 404, "not_found");
    await enqueuePrint({ kind: "order", orderId, copies: 1, reason: "manual" });
    return res.status(200).json({ ok: true });
  }

  // print the tickets that gave up again
  if (action === "retryFailed") {
    const docs = await recentFailed();
    const batch = adminDb.batch();
    docs.forEach((d) => batch.update(d.ref, { status: "queued", attempts: 0 }));
    await batch.commit();
    return res.status(200).json({ ok: true, retried: docs.length });
  }

  if (action === "clearQueue") {
    const snap = await adminDb.collection("printJobs").where("status", "in", ["queued", "sent"]).limit(200).get();
    const batch = adminDb.batch();
    snap.docs.forEach((d) => batch.update(d.ref, { status: "cancelled" }));
    await batch.commit();
    return res.status(200).json({ ok: true, cleared: snap.size });
  }

  return reject(res, 400, "bad_action");
}

export default async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (e) {
    console.error("printer api error", e);
    if (!res.headersSent) reject(res, 500, `server_error: ${String(e?.message || e).slice(0, 140)}`);
  }
}
