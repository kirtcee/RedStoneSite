// pages/api/testOrder.js
//
// TEMPORARY: the kitchen's "Test Order" button. Staff only. Puts a fake
// pay-at-store order straight onto the kitchen screen (no email, no
// payment) so the tablet, sound, popup and printer can be tested quickly.
// Every test order is named "TEST ORDER" and has test: true.
// REMOVE this file and the button in pages/kitchen.js before launch.
import { adminDb, adminSetupProblem } from "../../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { verifyStaff } from "../../utils/staffAuth";
import { getWaitTimes } from "../../utils/waitTimesServer";
import { clampWait, waitKey } from "../../utils/waitTimes";
import { TAX_RATE } from "../../utils/orderRules";

const SAMPLES = [
  [
    { type: "pizza-byo", size: "14", crust: "Original Hand Tossed", toppings: [], qty: 1, lineCents: 1599 },
    { type: "wings", count: 8, sauce: "Hot", serveStyle: "Sauced & Tossed", dips: { Ranch: 1 }, qty: 1, lineCents: 1299 },
  ],
  [
    {
      type: "pizza-byo", size: "12", crust: "Thin Crust", qty: 2, lineCents: 3398,
      toppings: ["Pepperoni", "Mushroom", "Green Pepper"],
      toppingPlacement: { Mushroom: "left", "Green Pepper": "right" },
      toppingAmount: { Pepperoni: "Extra" }, dips: { garlic: 2 }, bake: "well", note: "Cut in squares",
    },
    { type: "pizza-specialty", name: "Hawaiian", size: "16", qty: 1, lineCents: 2499 },
  ],
  [
    { type: "wings", count: 12, sauce: "Honey Garlic", serveStyle: "Sauce on Side", dips: { "Blue Cheese": 2 }, qty: 1, lineCents: 1899 },
    { type: "special", name: "Panzerotti", toppings: { meats: [], veggies: [], cheeses: [] }, qty: 1, lineCents: 1099 },
  ],
];

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "method_not_allowed" });
    const setup = adminSetupProblem();
    if (setup) return res.status(500).json({ ok: false, reason: setup });
    const staff = await verifyStaff(req.body?.idToken);
    if (!staff.ok) return res.status(staff.status).json({ ok: false, reason: staff.reason });

    const delivery = Math.random() < 0.5;
    const serviceMethod = delivery ? "Delivery" : "Carryout";
    const items = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
    const subtotalCents = items.reduce((t, it) => t + it.lineCents, 0);
    const deliveryCents = delivery ? 599 : 0;
    const taxCents = Math.round((subtotalCents + deliveryCents) * TAX_RATE);
    const wait = clampWait(serviceMethod, (await getWaitTimes())?.[waitKey(serviceMethod)]);

    const ref = await adminDb.collection("orders").add({
      test: true,
      items,
      appliedDeals: [],
      serviceMethod,
      orderTiming: "now",
      schedule: { date: null, time: null },
      location: delivery ? "123 Test Street, Hamilton" : "576 Concession Street",
      deliveryAddress: delivery ? { street: "123 Test Street", city: "Hamilton", postal: "L8V 1A1" } : null,
      delivery: delivery ? { minutes: 6, km: 2.1 } : null,
      contact: { name: "TEST ORDER", firstName: "TEST", lastName: "ORDER", phone: "000-000-0000", email: null },
      paymentMethod: "store",
      paid: false,
      fees: { deliveryCents, taxCents, tipCents: 0 },
      doorPayment: delivery ? { method: "cash", cashGivenCents: null } : null,
      orderNote: "This is a test order",
      subtotalCents,
      discountCents: 0,
      totalCents: subtotalCents + deliveryCents + taxCents,
      uid: null,
      pickupTime: Timestamp.fromMillis(Date.now() + wait * 60000),
      completed: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    return res.status(200).json({ ok: true, id: ref.id });
  } catch (e) {
    console.error("testOrder failed", e);
    return res.status(500).json({ ok: false, reason: String(e?.message || e).slice(0, 140) });
  }
}
