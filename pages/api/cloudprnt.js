// pages/api/cloudprnt.js
//
// The address the Star printer checks (Star CloudPRNT). It's put into the
// printer's own settings once (kitchen ☰ > Settings > Printer shows it, with
// its ?key=). Then, every few seconds:
//   POST   "anything to print?"  The printer sends its status (paper, cover,
//          online). We answer { jobReady, mediaTypes, jobToken }.
//   GET    "send it"  (?token=job id&type=image/png) We send the ticket as a
//          picture (or plain text if the printer asks for that).
//   DELETE "done"  (?token=...&code=200 OK) Printed, or an error code; a
//          failed ticket is tried again up to MAX_ATTEMPTS times.
// Wrong or missing key: 401, nothing is shown.
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { keyMatches, MAX_ATTEMPTS } from "../../utils/printerServer";
import { ticketPng, ticketText, testPng, testText } from "../../utils/kitchenTicket";

const MEDIA = ["image/png", "text/plain"];
const STATUS_WRITE_EVERY_MS = 30000; // don't write the printer's status on every check

const decode = (s) => {
  try {
    return decodeURIComponent(String(s ?? ""));
  } catch {
    return String(s ?? "");
  }
};

async function nextJob() {
  const snap = await adminDb.collection("printJobs").where("status", "==", "queued").limit(20).get();
  const jobs = snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  jobs.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
  return jobs[0] || null;
}

async function jobFor(token, status) {
  if (token) {
    const d = await adminDb.collection("printJobs").doc(String(token)).get();
    return d.exists ? { id: d.id, ref: d.ref, ...d.data() } : null;
  }
  // older printers that don't send the token: the oldest job in that state
  if (status === "queued") return nextJob();
  const snap = await adminDb.collection("printJobs").where("status", "==", status).limit(20).get();
  const jobs = snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  jobs.sort((a, b) => (a.createdMs || 0) - (b.createdMs || 0));
  return jobs[0] || null;
}

async function noteStatus(body) {
  const ref = adminDb.collection("settings").doc("printerStatus");
  const statusCode = decode(body?.statusCode) || "unknown";
  const snap = await ref.get();
  const prev = snap.exists ? snap.data() : {};
  const now = Date.now();
  if (prev.statusCode === statusCode && now - (prev.lastSeenMs || 0) < STATUS_WRITE_EVERY_MS) return;
  await ref.set({
    lastSeenMs: now,
    statusCode,
    mac: String(body?.printerMAC || prev.mac || "").slice(0, 40),
    printing: !!body?.printingInProgress,
  });
}

export default async function handler(req, res) {
  try {
    if (adminSetupProblem()) return res.status(500).end();
    if (!keyMatches(String(req.query.key || ""))) return res.status(401).end();

    if (req.method === "POST") {
      await noteStatus(req.body || {});
      const job = await nextJob();
      return res.status(200).json(job ? { jobReady: true, mediaTypes: MEDIA, jobToken: job.id } : { jobReady: false });
    }

    if (req.method === "GET") {
      const job = await jobFor(req.query.token, "queued");
      if (!job) return res.status(404).end();
      const type = MEDIA.includes(String(req.query.type)) ? String(req.query.type) : "image/png";
      let body;
      if (job.kind === "test") {
        body = type === "text/plain" ? Buffer.from(testText(), "utf8") : testPng();
      } else {
        const o = await adminDb.collection("orders").doc(String(job.orderId)).get();
        if (!o.exists) {
          await job.ref.update({ status: "failed", error: "order not found" });
          return res.status(404).end();
        }
        body =
          type === "text/plain"
            ? Buffer.from(ticketText(o.data(), o.id), "utf8")
            : ticketPng(o.data(), o.id, { copy: job.copy });
      }
      await job.ref.update({ status: "sent", sentAt: FieldValue.serverTimestamp(), attempts: (job.attempts || 0) + 1, type });
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).send(body);
    }

    if (req.method === "DELETE") {
      const job = await jobFor(req.query.token, "sent");
      if (job) {
        const code = decode(req.query.code) || "200 OK";
        const ok = code.startsWith("2");
        await job.ref.update(
          ok
            ? { status: "done", doneAt: FieldValue.serverTimestamp(), code }
            : { status: (job.attempts || 0) < MAX_ATTEMPTS ? "queued" : "failed", code }
        );
      }
      return res.status(200).end();
    }

    res.setHeader("Allow", "POST, GET, DELETE");
    return res.status(405).end();
  } catch (e) {
    console.error("cloudprnt error", e);
    if (!res.headersSent) res.status(500).end();
  }
}
