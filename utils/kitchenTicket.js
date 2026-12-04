// utils/kitchenTicket.js
//
// The printed kitchen ticket (Star printer, pages/api/cloudprnt.js): the same
// details as the kitchen screen, laid out for an 80 mm receipt.
//   CARRYOUT / DELIVERY in a big black bar, order number, name, phone, time,
//   address, how they're paying, the order note, every item with its details
//   (anything easy to miss, like CHEESE ONLY or NO SAUCE, in a black bar),
//   item notes, the total.
// ticketPng() is what the printer gets; ticketText() is a plain-text copy for
// printers that can't take pictures.
import { Receipt, wrapText, charsPerLine } from "./receiptImage";
import { kitchenItemLines } from "../components/KitchenItem";
import { formatMoney } from "../components/Pricing";
import { paymentLineFor } from "./orderRules";
import { orderRef, clockText, formatScheduleText, addressText } from "./orderText";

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
      ? "PAID BY CARD (charged on Accept)"
      : "PAID ONLINE"
    : isDelivery
    ? order.doorPayment?.method === "cash"
      ? "COLLECT: CASH AT DOOR"
      : order.doorPayment?.method === "card"
      ? "COLLECT: CARD AT DOOR"
      : "COLLECT AT DOOR"
    : "COLLECT: PAY AT STORE";
  return {
    isDelivery,
    ref: orderRef(id),
    timeLine: scheduled ? `SCHEDULED: ${scheduled}` : `${isDelivery ? "DELIVER BY" : "PICKUP AT"} ${when || "N/A"}`,
    asap: !scheduled,
    pay,
    extra: order.fees?.tipCents > 0 || order.doorPayment ? paymentLineFor(order, formatMoney) : null,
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

export function ticketPng(order, id, { copy = null } = {}) {
  const f = facts(order, id);
  const r = new Receipt();
  r.gap(6);
  r.text(f.isDelivery ? "DELIVERY" : "CARRYOUT", { size: "xl", align: "center", invert: true });
  r.gap(6);
  r.text(`#${f.ref}`, { size: "lg", align: "center" });
  if (copy) r.text(copy, { size: "sm", align: "center" });
  r.rule({ thick: 3 });

  r.wrap(order.contact?.name || "N/A", { size: "lg" });
  r.text(order.contact?.phone || "N/A", { size: "md" });
  r.gap(6);
  r.wrap(f.timeLine, { size: "md", invert: !f.asap });
  if (f.address) {
    r.gap(4);
    r.wrap(f.address, { size: "md" });
    if (order.delivery?.minutes != null) {
      r.text(`${order.delivery.minutes} min drive${order.delivery.km ? `, ${order.delivery.km} km` : ""}`, { size: "sm" });
    }
  }
  r.gap(6);
  r.wrap(f.pay, { size: "md", invert: !order.paid });
  if (f.extra) r.wrap(f.extra, { size: "sm" });

  if (order.orderNote) {
    r.rule();
    r.text("ORDER NOTE", { size: "sm", invert: true });
    r.wrap(order.orderNote, { size: "md" });
  }

  r.rule({ thick: 3 });
  for (const b of itemBlocks(order)) {
    r.wrap(`${b.qty}x ${b.title.toUpperCase()}`, { size: "lg", hang: 3 });
    for (const l of b.lines) {
      r.wrap(`${l.label ? `${l.label}: ` : ""}${l.text}`, { size: "md", indent: 2, hang: 2, invert: l.alert });
    }
    for (const p of b.parts) {
      const head = p.title.toLowerCase() === p.label.toLowerCase() ? p.title : `${p.label}: ${p.title}`;
      r.wrap(`> ${head.toUpperCase()}`, { size: "md", indent: 1, hang: 2 });
      for (const l of p.lines) {
        r.wrap(`${l.label ? `${l.label}: ` : ""}${l.text}`, { size: "md", indent: 3, hang: 2, invert: l.alert });
      }
    }
    if (b.note) r.wrap(`NOTE: ${b.note}`, { size: "md", indent: 2, hang: 2, invert: true });
    r.rule({ dashed: true, thick: 1 });
  }

  const count = (order.items || []).reduce((t, it) => t + (Number(it.qty) || 1), 0);
  r.pair(`${count} item${count === 1 ? "" : "s"}`, `TOTAL ${order.totalCents != null ? formatMoney(order.totalCents) : "N/A"}`, { size: "md" });
  r.gap(8);
  r.text(`Placed ${clockText(order.createdAt) || "N/A"}  Printed ${clockNow()}`, { size: "sm", align: "center" });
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
  add(f.timeLine);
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
  r.gap(6);
  r.text("TEST PRINT", { size: "xl", align: "center", invert: true });
  r.gap(10);
  r.text("Red Stone Pizza", { size: "lg", align: "center" });
  r.text("The printer is connected.", { size: "md", align: "center" });
  r.rule();
  r.text("Small text: abcdefghijklmnopqrstuvwxyz", { size: "sm" });
  r.text("Medium: 0123456789 $47.32", { size: "md" });
  r.text("Large: 2x LARGE PIZZA", { size: "lg" });
  r.text("CHEESE ONLY", { size: "md", invert: true });
  r.rule({ dashed: true, thick: 1 });
  r.text(`Printed ${clockNow()}`, { size: "sm", align: "center" });
  r.text(`${charsPerLine("md")} letters fit on a medium line`, { size: "sm", align: "center" });
  r.gap(40);
  return r.png();
}
export const testText = () => `TEST PRINT\nRed Stone Pizza\nThe printer is connected.\nPrinted ${clockNow()}\n\n\n`;
