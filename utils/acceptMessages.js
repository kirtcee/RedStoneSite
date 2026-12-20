// utils/acceptMessages.js
//
// What to tell staff when Accept fails, from the server's reason code
// (pages/api/acceptOrder.js, utils/stripeServer.js captureCardOrder).
export function acceptFailText(reason) {
  const r = String(reason || "");
  if (r === "card_canceled" || r === "card_requires_payment_method")
    return "The card payment was cancelled by the bank or expired.\nCall the customer to pay another way (in store or at the door).\n\n(" + r + ")";
  if (r.startsWith("card_"))
    return "The card payment isn't ready to take yet.\nWait 30 seconds and tap Accept again.\nThe card was NOT declined.\n\n(" + r + ")";
  if (r.startsWith("capture_failed"))
    return "Couldn't reach Stripe to take the payment.\nWait a few seconds and tap Accept again.\nThe card was NOT declined; don't call the customer about payment.\n\n(" + r + ")";
  if (r === "timeout" || r === "network" || /^HTTP 5\d\d/.test(r) || r.startsWith("server_error"))
    return "The connection was slow, so the screen stopped waiting.\nThe order may still accept by itself: wait 10 seconds.\nIf it doesn't, tap Accept again (the card is never charged twice).\nThe card was NOT declined.\n\n(" + r + ")";
  if (r === "test_site")
    return "This kitchen screen is on the TEST version of the site, so it can't take card payments.\nIn Settings, Kitchen address, tap Change and enter https://redstonepizza.net/kitchen\nThe card was NOT declined.\n\n(" + r + ")";
  if (r === "order_cancelled") return "This order was cancelled.";
  if (r === "staff_only" || /^HTTP 40[13]/.test(r)) return "The kitchen screen isn't signed in. Sign in again and retry.\n\n(" + r + ")";
  return "Couldn't accept the order. Tap Accept again.\nIf it keeps failing, call the owner.\n\n(" + (r || "unknown") + ")";
}
