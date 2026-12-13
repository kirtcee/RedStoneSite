// scripts/delete-test-orders.mjs
//
// Deletes the orders (and their print jobs) placed before launch, so stats,
// Order History and "returning customer" counts start fresh. Run on your
// Mac from the project folder (it reads the Firebase Admin keys from
// .env.local):
//
//   node --env-file=.env.local scripts/delete-test-orders.mjs          (only lists)
//   node --env-file=.env.local scripts/delete-test-orders.mjs --yes    (deletes)
//
// By default everything placed before right now counts as a test. To keep
// orders after a certain moment, add e.g. --before 2026-12-13T15:00
// (Toronto time). Money is not touched: refunds and payments stay in Stripe.
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const args = process.argv.slice(2);
const doDelete = args.includes("--yes");
const beforeArg = args[args.indexOf("--before") + 1];
let cutoff = new Date();
if (args.includes("--before")) {
  // a Toronto wall-clock time; -05:00 is Eastern Standard Time (winter)
  cutoff = new Date(`${beforeArg}:00-05:00`);
  if (Number.isNaN(cutoff.getTime())) {
    console.error(`Couldn't read the time "${beforeArg}". Use the form 2026-12-13T15:00`);
    process.exit(1);
  }
}

const clean = (v) => (v == null ? v : String(v).replace(/^[\s"'\\]+|[\s"',\\]+$/g, ""));
const projectId = clean(process.env.FIREBASE_ADMIN_PROJECT_ID);
const clientEmail = clean(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
const privateKey = clean(process.env.FIREBASE_ADMIN_PRIVATE_KEY)?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("The Firebase Admin keys aren't in .env.local (FIREBASE_ADMIN_PROJECT_ID, _CLIENT_EMAIL, _PRIVATE_KEY).");
  process.exit(1);
}
initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore();

const when = (ts) =>
  ts?.toDate
    ? ts.toDate().toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })
    : "no date";

async function deleteAll(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

const orders = await db.collection("orders").where("createdAt", "<", Timestamp.fromDate(cutoff)).get();
const jobs = await db.collection("printJobs").where("createdMs", "<", cutoff.getTime()).get();

console.log(`Orders placed before ${cutoff.toLocaleString("en-CA", { timeZone: "America/Toronto" })} (Toronto): ${orders.size}`);
orders.docs.slice(0, 15).forEach((d) => {
  const o = d.data();
  console.log(`  ${when(o.createdAt)}  ${o.contact?.name || "no name"}  ${o.serviceMethod || ""}  $${((o.totalCents || 0) / 100).toFixed(2)}`);
});
if (orders.size > 15) console.log(`  ...and ${orders.size - 15} more`);
console.log(`Print jobs before then: ${jobs.size}`);

if (!doDelete) {
  console.log("\nNothing deleted. If that list is right, run it again with --yes at the end.");
  process.exit(0);
}
await deleteAll(orders.docs.map((d) => d.ref));
await deleteAll(jobs.docs.map((d) => d.ref));
console.log(`\nDeleted ${orders.size} orders and ${jobs.size} print jobs.`);
process.exit(0);
