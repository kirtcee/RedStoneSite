// utils/kitchenTicket.js
//
// The printed kitchen ticket (pages/api/cloudprnt.js, printed by the Pi
// bridge or the Star): the same details as the kitchen screen, laid out like
// a DoorDash ticket on 80 mm paper. Store name and order type at the top,
// then small labels with the details under them (name, phone, time,
// address, order number, payment), every item with its price on the right
// and its details under it (anything easy to miss, like NO CHEESE, in bold),
// then the money and the time it was placed and printed.
// ticketPng() is what the printer gets; ticketText() is a plain-text copy.
import { Receipt, wrapText } from "./receiptImage";
import { kitchenItemLines } from "../components/KitchenItem";
import { formatMoney } from "../components/Pricing";
import { paymentLineFor, deliveryCheckText, savingsToShow } from "./orderRules";
import { orderRef, clockText, formatScheduleText, addressText, addressDetailLines, customerBadges } from "./orderText";

const clockNow = () =>
  new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });

function facts(order, id) {
  const isDelivery = order.serviceMethod === "Delivery";
  const scheduled =
    order.orderTiming === "later" && order.schedule?.date
      ? formatScheduleText(order.schedule.date, order.schedule.time)
      : null;
  const when = clockText(order.pickupTime);
  const pay = order.paid
    ? order.cardStatus === "held"
      ? "Paid by card (charged on Accept)"
      : "Paid online"
    : isDelivery
    ? order.doorPayment?.method === "cash"
      ? "Collect: cash at door"
      : order.doorPayment?.method === "card"
      ? "Collect: card at door"
      : "Collect at door"
    : "Collect: pay at store";
  return {
    isDelivery,
    ref: orderRef(id),
    timeLabel: scheduled ? "Scheduled For" : isDelivery ? "Deliver By" : "Pickup Time",
    timeText: scheduled || when || "N/A",
    scheduled: !!scheduled,
    pay,
    // more than the line above says: a tip, or change for a bill
    extra: order.fees?.tipCents > 0 || order.doorPayment?.cashGivenCents ? paymentLineFor(order, formatMoney) : null,
    address: isDelivery ? addressText(order.deliveryAddress) || order.location || "N/A" : null,
  };
}

function itemBlocks(order) {
  return (order.items || []).map((it) => {
    const { title, lines, parts } = kitchenItemLines(it);
    return {
      qty: Number(it.qty) || 1,
      title,
      price: Number.isFinite(it.lineCents) ? formatMoney(it.lineCents) : "",
      lines,
      parts,
      note: it.note || null,
    };
  });
}

const lineText = (l) => `${l.label ? `${l.label}: ` : ""}${l.text}`;

// small label, then the detail under it
function field(r, label, value, { size = "md", bold = false } = {}) {
  r.text(label, { size: "sm" });
  r.wrap(value, { size, bold });
  r.gap(8);
}

export function ticketPng(order, id, { copy = null } = {}) {
  const f = facts(order, id);
  const r = new Receipt();
  r.gap(10);
  r.text("Red Stone Pizza", { size: "xl", bold: true, align: "center" });
  r.gap(2);
  r.text(f.isDelivery ? "Delivery" : "Carryout", { size: "lg", align: "center" });
  if (copy) r.text(copy, { size: "sm", align: "center" });
  r.rule();

  field(r, "Customer Name", order.contact?.name || "N/A", { size: "lg", bold: true });
  field(r, "Phone", order.contact?.phone || "N/A");
  if (customerBadges(order).length) field(r, "Customer", customerBadges(order).map((b) => b.text).join(", "));
  field(r, f.timeLabel, f.timeText, { bold: f.scheduled });
  if (f.address) {
    r.text("Delivery Address", { size: "sm" });
    r.wrap(f.address);
    for (const l of addressDetailLines(order.deliveryAddress)) r.wrap(l, { bold: true });
    if (order.delivery?.minutes != null) {
      r.text(`${order.delivery.minutes} min drive${order.delivery.km ? `, ${order.delivery.km} km` : ""}`, { size: "sm" });
    }
    if (deliveryCheckText(order)) r.wrap(deliveryCheckText(order), { bold: true });
    r.gap(8);
  }
  field(r, "Order Number", `#${f.ref}`);
  r.text("Payment", { size: "sm" });
  r.wrap(f.pay, { bold: !order.paid });
  if (f.extra) r.wrap(f.extra, { size: "sm" });
  r.gap(8);
  const count = (order.items || []).reduce((t, it) => t + (Number(it.qty) || 1), 0);
  field(r, "Total Items", `${count} item${count === 1 ? "" : "s"}`);

  if (order.orderNote) {
    r.rule();
    r.text("Order Note", { size: "sm" });
    r.wrap(order.orderNote, { bold: true });
  }

  r.rule();
  itemBlocks(order).forEach((b, n) => {
    if (n) r.rule({ space: 8 });
    r.pair(`${b.qty}× ${b.title}`, b.price, { bold: true, rightBold: false });
    for (const l of b.lines) r.wrap(lineText(l), { indent: 1, bold: !!l.alert });
    for (const p of b.parts) {
      const head = p.title.toLowerCase() === p.label.toLowerCase() ? p.title : `${p.label}: ${p.title}`;
      r.wrap(head, { indent: 1, bold: true });
      for (const l of p.lines) r.wrap(lineText(l), { indent: 2, bold: !!l.alert });
    }
    if (b.note) r.wrap(`Note: ${b.note}`, { indent: 1, bold: true });
  });

  r.rule();
  const fees = order.fees || {};
  r.text(`${count} total item${count === 1 ? "" : "s"}`);
  r.gap(4);
  if (savingsToShow(order)) r.pair("Deal savings", `-${formatMoney(savingsToShow(order))}`);
  // pays in store / at the door: the subtotal is what staff key into the POS
  // (pay at the door: food plus the delivery fee)
  const inPerson = !order.paid && order.cardStatus !== "held";
  const posWithFee = inPerson && fees.deliveryCents > 0 && order.subtotalCents != null;
  const big = { bold: true, size: "lg" };
  if (order.subtotalCents != null) {
    r.pair("Subtotal", formatMoney(order.subtotalCents), inPerson && !posWithFee ? big : undefined);
  }
  if (fees.deliveryCents > 0) r.pair("Delivery fee", formatMoney(fees.deliveryCents));
  if (posWithFee) r.pair("Subtotal + delivery", formatMoney(order.subtotalCents + fees.deliveryCents), big);
  if (fees.taxCents != null) r.pair("Tax", formatMoney(fees.taxCents));
  if (fees.tipCents > 0) r.pair("Tip", formatMoney(fees.tipCents));
  r.gap(4);
  r.pair("Total", order.totalCents != null ? formatMoney(order.totalCents) : "N/A", { size: "lg", bold: true });
  r.rule();
  r.text(`Placed ${clockText(order.createdAt) || "N/A"}, printed ${clockNow()}`, { size: "sm", align: "center" });
  r.gap(40);
  return r.png();
}

export function ticketText(order, id) {
  const f = facts(order, id);
  const n = 48;
  const lines = [];
  const add = (s, indent = 0) => wrapText(s, n - indent).forEach((l) => lines.push(" ".repeat(indent) + l));
  const rule = (c = "-") => lines.push(c.repeat(n));
  add(`*** ${f.isDelivery ? "DELIVERY" : "CARRYOUT"} ***  #${f.ref}`);
  rule("=");
  add(order.contact?.name || "N/A");
  add(order.contact?.phone || "N/A");
  add(`${f.timeLabel}: ${f.timeText}`);
  if (f.address) add(f.address);
  add(f.pay);
  if (f.extra) add(f.extra);
  if (order.orderNote) {
    rule();
    add(`ORDER NOTE: ${order.orderNote}`);
  }
  rule("=");
  for (const b of itemBlocks(order)) {
    add(`${b.qty}x ${b.title.toUpperCase()}`);
    for (const l of b.lines) add(`${l.alert ? "!! " : ""}${l.label ? `${l.label}: ` : ""}${l.text}`, 3);
    for (const p of b.parts) {
      add(`> ${p.label}: ${p.title}`, 2);
      for (const l of p.lines) add(`${l.alert ? "!! " : ""}${l.label ? `${l.label}: ` : ""}${l.text}`, 4);
    }
    if (b.note) add(`NOTE: ${b.note}`, 3);
    rule();
  }
  add(`TOTAL ${order.totalCents != null ? formatMoney(order.totalCents) : "N/A"}`);
  add(`Placed ${clockText(order.createdAt) || "N/A"}  Printed ${clockNow()}`);
  lines.push("", "", "");
  return lines.join("\n");
}

// "Test Print" from kitchen Settings
export function testPng() {
  const r = new Receipt();
  r.gap(10);
  r.text("Red Stone Pizza", { size: "xl", bold: true, align: "center" });
  r.gap(2);
  r.text("Test Print", { size: "lg", align: "center" });
  r.rule();
  r.text("The printer is connected.", { size: "md" });
  r.gap(8);
  r.text("Small: abcdefghijklmnopqrstuvwxyz", { size: "sm" });
  r.text("Medium: 0123456789 $47.32", { size: "md" });
  r.text("Medium bold: CHEESE ONLY", { size: "md", bold: true });
  r.text("Large: 2× Large Pizza", { size: "lg" });
  r.rule();
  r.pair("1× Large Pepperoni", "$18.99", { bold: true, rightBold: false });
  r.wrap("Well done", { indent: 1 });
  r.wrap("NO CHEESE", { indent: 1, bold: true });
  r.rule();
  r.text(`Printed ${clockNow()}`, { size: "sm", align: "center" });
  r.gap(40);
  return r.png();
}
export const testText = () => `TEST PRINT\nRed Stone Pizza\nThe printer is connected.\nPrinted ${clockNow()}\n\n\n`;
