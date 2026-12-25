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
import { keyMatches, printerKey, MAX_ATTEMPTS } from "../../utils/printerServer";
import { ticketPng, ticketText, testPng, testText } from "../../utils/kitchenTicket";

// Only the picture: it's the ticket design. (Plain text was a fallback, but
// it prints a bare-looking ticket with no bold or big type.)
const MEDIA = ["image/png"];
const STATUS_WRITE_EVERY_MS = 30000; // don't write the printer's status on every check

const decode = (s) => {
  try {
    return decodeURIComponent(String(s ?? ""));
  } catch {
    return String(s ?? "");
  }
};

// A ticket handed out but never confirmed (the printer or the kitchen app
// lost power or connection mid-print) goes back in the queue after this.
const STUCK_MS = 2 * 60000;

async function recoverStuck() {
  const snap = await adminDb.collection("printJobs").where("status", "==", "sent").limit(10).get();
  const now = Date.now();
  await Promise.all(
    snap.docs
      .filter((d) => now - (d.data().sentMs || now) > STUCK_MS)
      // reprint: true labels the ticket, since the first one may well have
      // printed and only the printer's "done" got lost
      .map((d) => d.ref.update({ status: (d.data().attempts || 0) < MAX_ATTEMPTS ? "queued" : "failed", code: "no answer", reprint: true }))
  );
}

async function nextJob() {
  await recoverStuck();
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

// Printer activity (kitchen Settings > Printer activity): the last few
// things the printer asked for and what happened, so problems can be seen
// without the server logs. Quiet checks with nothing to print aren't logged.
const LOG_KEEP = 25;
async function logEvent(entry) {
  try {
    const ref = adminDb.collection("settings").doc("printerLog");
    const snap = await ref.get();
    const events = snap.exists && Array.isArray(snap.data().events) ? snap.data().events : [];
    events.unshift({ t: Date.now(), ...entry });
    await ref.set({ events: events.slice(0, LOG_KEEP) });
  } catch (e) {
    console.warn("printer log failed", e?.message);
  }
}

// The key from the address. Some printers add their own details to the
// address with a second "?" (…?key=abc?mac=…), so look for it in the raw URL.
function givenKey(req) {
  const q = String(req.query.key || "");
  if (keyMatches(q)) return q;
  const m = String(req.url || "").match(/[?&]key=([a-f0-9]{32})/i);
  return m ? m[1] : q;
}
// the printer's own details, wherever it put them
function param(req, name) {
  if (req.query[name] != null) return String(req.query[name]);
  const m = String(req.url || "").match(new RegExp(`[?&]${name}=([^&?]*)`, "i"));
  return m ? decode(m[1]) : undefined;
}

export default async function handler(req, res) {
  let job = null;
  try {
    if (adminSetupProblem()) return res.status(500).end();
    if (!keyMatches(givenKey(req))) {
      // only log it when the right key is in there somewhere (a mangled address)
      const want = printerKey();
      if (want && String(req.url || "").includes(want)) await logEvent({ what: "refused", method: req.method, url: String(req.url).replace(want, "KEY").slice(0, 200) });
      return res.status(401).end();
    }

    if (req.method === "POST") {
      await noteStatus(req.body || {});
      job = await nextJob();
      if (job) await logEvent({ what: "offered", job: job.id, kind: job.kind, status: decode(req.body?.statusCode) });
      return res.status(200).json(job ? { jobReady: true, mediaTypes: MEDIA, jobToken: job.id } : { jobReady: false });
    }

    if (req.method === "GET") {
      job = await jobFor(param(req, "token"), "queued");
      if (!job) {
        await logEvent({ what: "no-job", method: "GET", token: param(req, "token") || null, type: param(req, "type") || null });
        return res.status(404).end();
      }
      const asked = param(req, "type");
      const type = MEDIA.includes(String(asked)) ? String(asked) : "image/png";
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
            : ticketPng(o.data(), o.id, { copy: job.reprint ? "REPRINT: may be a duplicate" : job.copy });
      }
      // Hand it out only once: if the printer and the kitchen app both ask
      // for the same ticket, only the first gets it (no double prints).
      const by = String(param(req, "mac") || "").slice(0, 40);
      const claimed = await adminDb.runTransaction(async (tx) => {
        const d = await tx.get(job.ref);
        if (!d.exists || d.data().status !== "queued") return false;
        tx.update(job.ref, {
          status: "sent",
          sentAt: FieldValue.serverTimestamp(),
          sentMs: Date.now(),
          attempts: (d.data().attempts || 0) + 1,
          type,
          by,
        });
        return true;
      });
      if (!claimed) {
        await logEvent({ what: "taken", job: job.id, by });
        return res.status(404).end();
      }
      await logEvent({ what: job.reprint ? "sent again" : "sent", job: job.id, kind: job.kind, type, asked: asked || null, bytes: body.length, by });
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).send(body);
    }

    if (req.method === "DELETE") {
      job = await jobFor(param(req, "token"), "sent");
      const code = decode(param(req, "code")) || "200 OK";
      await logEvent({ what: "result", job: job?.id || null, code });
      if (job) {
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
    await logEvent({ what: "error", method: req.method, job: job?.id || null, error: String(e?.message || e).slice(0, 200) });
    if (!res.headersSent) res.status(500).end();
  }
}
