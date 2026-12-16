// pages/api/stripeWebhook.js
//
// Stripe calls this when a payment succeeds, so a paid order still reaches
// the kitchen even if the customer closed the page before the browser
// could report back. Set up in Stripe: Developers -> Webhooks -> Add
// endpoint -> https://<your-domain>/api/stripeWebhook with the events
// payment_intent.succeeded AND payment_intent.amount_capturable_updated,
// then put its signing secret (whsec_...) in the
// STRIPE_WEBHOOK_SECRET environment variable.
import { getStripe, finalizeCardOrder } from "../../utils/stripeServer";

// Stripe signs the raw request body, so Next must not parse it first.
export const config = { api: { bodyParser: false } };

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }
  // STRIPE_WEBHOOK_SECRET: the destination's signing secret (whsec_...).
  // Several may be given, separated by commas (e.g. live and test). Spaces,
  // line breaks and quotes from pasting are removed; a whsec_ never has any.
  const secrets = String(process.env.STRIPE_WEBHOOK_SECRET || "")
    .split(",")
    .map((x) => x.replace(/[\s"']+/g, ""))
    .filter(Boolean);
  if (!secrets.length) {
    console.error("stripeWebhook: STRIPE_WEBHOOK_SECRET is not set");
    res.status(500).end();
    return;
  }

  let event;
  let raw = Buffer.alloc(0);
  const sig = req.headers["stripe-signature"];
  const stripe = await getStripe();
  try {
    raw = await readRawBody(req);
  } catch (e) {
    console.error("stripeWebhook: could not read the request", e?.message);
  }
  let stripeError = "";
  for (const secret of secrets) {
    try {
      event = stripe.webhooks.constructEvent(raw, sig, secret);
      break;
    } catch (e) {
      stripeError = e?.message || String(e);
    }
  }
  // Stripe's newer "thin" notifications (e.g. the v2.core.event_destination.ping
  // that the Ping button sends) are signed the same way but must be checked
  // with parseEventNotification. None of them is an order, so once the
  // signature checks out, just say thanks.
  if (!event && /thin event/i.test(stripeError)) {
    for (const secret of secrets) {
      try {
        const note = stripe.parseEventNotification(raw, sig, secret);
        res.status(200).json({ received: true, type: note?.type || "thin" });
        return;
      } catch (e) {
        stripeError = e?.message || String(e);
      }
    }
  }
  if (!event) {
    // Not really from Stripe, or the secret isn't this destination's. The
    // reply shows in Stripe's delivery log, so it says enough to tell which:
    // what the saved secret looks like, and whether the request arrived whole.
    const declared = Number(req.headers["content-length"]) || null;
    const looks = secrets
      .map((x) => `${x.slice(0, 10)}...${x.slice(-4)} (${x.length} characters)`)
      .join(", ");
    const msg =
      `Invalid signature. Saved STRIPE_WEBHOOK_SECRET: ${looks}. ` +
      `Request: ${raw.length} bytes received${declared != null ? ` of ${declared} sent` : ""}, ` +
      `signature header ${sig ? "present" : "MISSING"}. ` +
      `Stripe library says: ${stripeError.slice(0, 160)} ` +
      `Signature timestamp: ${String(sig || "").match(/t=(\d+)/)?.[1] || "none"}, server time: ${Math.floor(Date.now() / 1000)}.`;
    console.error("stripeWebhook:", msg);
    res.status(400).send(msg);
    return;
  }

  try {
    // succeeded: charged at once; amount_capturable_updated: card held until
    // the kitchen accepts (both need adding to the webhook destination in Stripe)
    if (event.type === "payment_intent.succeeded" || event.type === "payment_intent.amount_capturable_updated") {
      const orderId = event.data.object?.metadata?.pendingOrderId;
      if (orderId) await finalizeCardOrder(orderId);
    }
    res.status(200).json({ received: true });
  } catch (e) {
    // A 500 makes Stripe retry later.
    console.error("stripeWebhook handling failed", e);
    res.status(500).end();
  }
}
