// utils/receiptImage.js
//
// Draws a receipt as a black-and-white PNG for the Star printer (CloudPRNT,
// pages/api/cloudprnt.js), using only Node's built-in zlib. Letters come
// from utils/receiptFont.js (made by scripts/receipt-font.py).
//
//   const r = new Receipt();
//   r.text("CARRYOUT", { size: "xl", align: "center", invert: true });
//   r.wrap("LEFT HALF: Mushroom, Green Pepper", { indent: 2 });
//   r.rule(); r.gap(20);
//   const png = r.png();
import zlib from "zlib";
import { RECEIPT_FONT } from "./receiptFont";

export const PAPER_DOTS = 576; // 72 mm printable at 203 dpi (80 mm paper)
const MARGIN = 8;

// letters the font doesn't have -> close plain ones
const SWAPS = { "×": "x", "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", "•": "*", "…": "...", "é": "e", "è": "e", "ê": "e", "à": "a", "ç": "c", "ô": "o", "ü": "u", "ñ": "n", "°": " " };
export const plain = (s) =>
  String(s ?? "")
    .normalize("NFC")
    .replace(/[^\x20-\x7e]/g, (c) => SWAPS[c] ?? (c.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "") || "?"));

const glyphs = {};
function font(size) {
  if (!glyphs[size]) {
    const f = RECEIPT_FONT[size];
    glyphs[size] = { ...f, bytes: Buffer.from(f.data, "base64"), rowBytes: Math.ceil(f.w / 8) };
  }
  return glyphs[size];
}
export const charsPerLine = (size, indent = 0) => Math.floor((PAPER_DOTS - MARGIN * 2) / font(size).w) - indent;

// word-wrap to n letters per line (long words are split)
export function wrapText(s, n) {
  const out = [];
  for (const para of plain(s).split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (word.length > n) {
        if (line) {
          out.push(line);
          line = "";
        }
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= n) line += " " + word;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export class Receipt {
  constructor() {
    this.rows = []; // each row: Uint8Array(PAPER_DOTS), 1 = black
  }
  blank(n) {
    for (let i = 0; i < n; i++) this.rows.push(new Uint8Array(PAPER_DOTS));
  }
  gap(n = 12) {
    this.blank(n);
    return this;
  }
  rule({ thick = 2, dashed = false } = {}) {
    this.blank(8);
    for (let t = 0; t < thick; t++) {
      const row = new Uint8Array(PAPER_DOTS);
      for (let x = MARGIN; x < PAPER_DOTS - MARGIN; x++) if (!dashed || x % 12 < 7) row[x] = 1;
      this.rows.push(row);
    }
    this.blank(8);
    return this;
  }
  // one line of text (cut off if too long). invert = white letters on a black bar.
  text(s, { size = "md", align = "left", indent = 0, invert = false } = {}) {
    const f = font(size);
    const str = plain(s).slice(0, charsPerLine(size));
    const width = str.length * f.w;
    let x0 = MARGIN + indent * f.w;
    if (align === "center") x0 = Math.floor((PAPER_DOTS - width) / 2);
    if (align === "right") x0 = PAPER_DOTS - MARGIN - width;
    const pad = invert ? 4 : 0;
    for (let y = -pad; y < f.h + pad; y++) {
      const row = new Uint8Array(PAPER_DOTS);
      if (invert) {
        const from = align === "center" || width > PAPER_DOTS - 2 * MARGIN - 20 ? MARGIN : x0 - 8;
        const to = align === "center" ? PAPER_DOTS - MARGIN : Math.min(PAPER_DOTS - MARGIN, x0 + width + 8);
        for (let x = from; x < to; x++) row[x] = 1;
      }
      if (y >= 0 && y < f.h) {
        for (let i = 0; i < str.length; i++) {
          const code = str.charCodeAt(i) - 32;
          const base = (code * f.h + y) * f.rowBytes;
          for (let gx = 0; gx < f.w; gx++) {
            const on = (f.bytes[base + (gx >> 3)] >> (7 - (gx & 7))) & 1;
            const x = x0 + i * f.w + gx;
            if (on && x >= 0 && x < PAPER_DOTS) row[x] = invert ? 0 : 1;
          }
        }
      }
      this.rows.push(row);
    }
    if (invert) this.blank(4);
    return this;
  }
  // text that wraps onto as many lines as it needs; later lines keep the indent
  wrap(s, { size = "md", indent = 0, hang = 0, invert = false, align = "left" } = {}) {
    const lines = wrapText(s, charsPerLine(size, indent + hang) + hang);
    lines.forEach((l, i) => this.text(l, { size, indent: i === 0 ? indent : indent + hang, invert, align }));
    return this;
  }
  // left text and right text on one line ("Total ....... $47.32")
  pair(left, right, { size = "md" } = {}) {
    const n = charsPerLine(size);
    const r = plain(right);
    const l = plain(left).slice(0, Math.max(0, n - r.length - 1));
    return this.text(l + " ".repeat(Math.max(1, n - l.length - r.length)) + r, { size });
  }

  png() {
    const width = PAPER_DOTS;
    const height = Math.max(1, this.rows.length);
    const rowBytes = width / 8;
    const raw = Buffer.alloc((rowBytes + 1) * height);
    this.rows.forEach((row, y) => {
      const o = y * (rowBytes + 1);
      raw[o] = 0; // no filter
      for (let x = 0; x < width; x++) {
        // 1-bit greyscale: 1 = white, so black pixels stay 0
        if (!row[x]) raw[o + 1 + (x >> 3)] |= 0x80 >> (x & 7);
      }
    });
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 1; // bit depth
    ihdr[9] = 0; // greyscale
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
