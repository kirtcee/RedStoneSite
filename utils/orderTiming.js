// utils/orderTiming.js
//
// The ready / delivery time a kitchen accepts an order with. Shared by the
// kitchen screen (to show "Ready in 25 min, 6:45 PM" before Accept) and the
// server (pages/api/acceptOrder.js, updateOrderTime.js), so both agree.
//   ASAP orders: the site's current wait time for that service, plus the
//     kitchen's +5 / -5 taps, never under the minimum (20 carryout / 45
//     delivery), counted from the moment it's accepted.
//   Scheduled orders: the time the customer chose, plus any taps, never
//     earlier than 5 minutes from now.
import { MIN_WAIT, clampWait, waitKey } from "./waitTimes";
import { torontoToDate } from "./storeHours";

// Card payments are held at checkout and charged on Accept, unless the order
// is further ahead than a card hold can last (Stripe holds last about 7
// days): those are charged straight away. Shared by checkout's card form and
// the server (pages/api/createPayment.js), which must agree.
export const HOLD_MAX_MS = 6 * 24 * 3600 * 1000;
export const holdCardFor = (dueMs, now = Date.now()) => !(dueMs > 0) || dueMs - now < HOLD_MAX_MS;

export const TIME_STEP = 5; // minutes per +5 / -5 tap
export const MAX_ADJUST = 180; // largest total change, either way
export const EMAIL_IF_MOVED = 10; // email the customer when the time moves this much

export function scheduledMs(order) {
  const d = order?.orderTiming === "later" && order?.schedule?.date ? torontoToDate(order.schedule.date, order.schedule.time) : null;
  return d && !isNaN(d.getTime()) ? d.getTime() : null;
}

// The time to accept with. adjust: minutes from the kitchen's taps.
export function acceptReadyMs(order, waitTimes, adjust = 0, now = Date.now()) {
  const key = waitKey(order?.serviceMethod);
  const sched = scheduledMs(order);
  if (sched) return Math.max(sched + adjust * 60000, now + TIME_STEP * 60000);
  const base = clampWait(order?.serviceMethod, waitTimes?.[key]);
  const minutes = Math.max(MIN_WAIT[key], base + adjust);
  return now + minutes * 60000;
}

export const cleanAdjust = (n) => {
  const v = Math.round(Number(n) / TIME_STEP) * TIME_STEP;
  return Number.isFinite(v) ? Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, v)) : 0;
};

export const clockFor = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
