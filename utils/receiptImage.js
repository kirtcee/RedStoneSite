// utils/receiptImage.js
//
// Draws a receipt as a black-and-white PNG for the Star printer (CloudPRNT,
// pages/api/cloudprnt.js), using only Node's built-in zlib. Letters come
// from utils/receiptFont.js (made by scripts/receipt-font.py): Inter, in a
// regular and a bold weight, each letter its own width.
//
//   const r = new Receipt();
//   r.text("Red Stone Pizza", { size: "lg", bold: true, align: "center" });
//   r.wrap("LEFT HALF: Mushroom, Green Pepper", { indent: 1 });
//   r.pair("1x Large Pizza", "$18.99", { bold: true });
//   r.rule({ dashed: true }); r.gap(20);
//   const png = r.png();
import zlib from "zlib";
import { RECEIPT_FONT } from "./receiptFont";

export const PAPER_DOTS = 576; // 72 mm printable at 203 dpi (80 mm paper)
const MARGIN = 10;
const INDENT = 22; // dots per indent step
const WIDTH = PAPER_DOTS - MARGIN * 2;

// letters the font doesn't have -> close plain ones
const SWAPS = { "−": "-", "\u00a0": " ", "\t": " " };

const fonts = {};
function font(size, bold) {
  const name = size + (bold ? "b" : "");
  if (!fonts[name]) {
    const f = RECEIPT_FONT[name];
    const index = new Map([...f.chars].map((c, i) => [c, i]));
    fonts[name] = { ...f, index, bytes: Buffer.from(f.data, "base64"), rowBytes: Math.ceil(f.bw / 8) };
  }
  return fonts[name];
}

export function plain(s, size = "md") {
  const f = font(size, false);
  return [...String(s ?? "").normalize("NFC")]
    .map((c) => {
      if (f.index.has(c)) return c;
      if (SWAPS[c] != null) return SWAPS[c];
      const base = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return [...base].every((x) => f.index.has(x)) && base ? base : "?";
    })
    .join("");
}

// how many dots wide a line of text is
export function measure(s, { size = "md", bold = false } = {}) {
  const f = font(size, bold);
  let w = 0;
  for (const c of plain(s, size)) w += f.adv[f.index.get(c)] || 0;
  return w;
}

// word-wrap to a width in dots (long words are split)
export function wrapWidth(s, maxW, opts = {}) {
  const out = [];
  const fits = (t) => measure(t, opts) <= maxW;
  for (const para of plain(s, opts.size).split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (!fits(word)) {
        let n = word.length - 1;
        while (n > 1 && !fits(word.slice(0, n))) n--;
        if (line) {
          out.push(line);
          line = "";
        }
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      if (!line) line = word;
      else if (fits(line + " " + word)) line += " " + word;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

// plain-text helpers (ticketText): letters per line for a fixed-width printer font
export const charsPerLine = () => 48;
export function wrapText(s, n) {
  const out = [];
  for (const para of String(s ?? "").split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (word.length > n) {
        if (line) out.push(line), (line = "");
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= n) line += " " + word;
      else out.push(line), (line = word);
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

  rule({ thick = 2, dashed = true, space = 10 } = {}) {
    this.blank(space);
    for (let t = 0; t < thick; t++) {
      const row = new Uint8Array(PAPER_DOTS);
      for (let x = MARGIN; x < PAPER_DOTS - MARGIN; x++) if (!dashed || x % 14 < 8) row[x] = 1;
      this.rows.push(row);
    }
    this.blank(space);
    return this;
  }

  // draw pieces of text on one line: [{ s, x, size, bold }]
  line(pieces, size) {
    const h = Math.max(...pieces.map((p) => font(p.size || size, p.bold).h));
    const rows = Array.from({ length: h }, () => new Uint8Array(PAPER_DOTS));
    for (const p of pieces) {
      const f = font(p.size || size, p.bold);
      const top = h - f.h; // line the letters up at the bottom
      let x = p.x;
      for (const c of plain(p.s, p.size || size)) {
        const i = f.index.get(c);
        for (let y = 0; y < f.h; y++) {
          const base = (i * f.h + y) * f.rowBytes;
          const row = rows[top + y];
          for (let gx = 0; gx < f.bw; gx++) {
            if ((f.bytes[base + (gx >> 3)] >> (7 - (gx & 7))) & 1) {
              const px = x - f.lead + gx;
              if (px >= 0 && px < PAPER_DOTS) row[px] = 1;
            }
          }
        }
        x += f.adv[i];
      }
    }
    this.rows.push(...rows);
    return this;
  }

  // one line of text (cut off if too long)
  text(s, { size = "md", bold = false, align = "left", indent = 0 } = {}) {
    const left = MARGIN + indent * INDENT;
    let str = plain(s, size);
    while (str && measure(str, { size, bold }) > PAPER_DOTS - MARGIN - left) str = str.slice(0, -1);
    const w = measure(str, { size, bold });
    const x = align === "center" ? Math.floor((PAPER_DOTS - w) / 2) : align === "right" ? PAPER_DOTS - MARGIN - w : left;
    return this.line([{ s: str, x, size, bold }], size);
  }

  // text that wraps onto as many lines as it needs (all lines keep the indent)
  wrap(s, { size = "md", bold = false, align = "left", indent = 0 } = {}) {
    for (const l of wrapWidth(s, WIDTH - indent * INDENT, { size, bold })) this.text(l, { size, bold, align, indent });
    return this;
  }

  // left text (wraps) and right text on the first line ("1x Large Pizza   $18.99")
  pair(left, right, { size = "md", bold = false, rightBold = bold, indent = 0 } = {}) {
    const rw = measure(right, { size, bold: rightBold });
    const leftX = MARGIN + indent * INDENT;
    const lines = wrapWidth(left, PAPER_DOTS - MARGIN - leftX - (rw ? rw + 16 : 0), { size, bold });
    lines.forEach((l, i) => {
      const pieces = [{ s: l, x: leftX, size, bold }];
      if (i === 0 && right) pieces.push({ s: right, x: PAPER_DOTS - MARGIN - rw, size, bold: rightBold });
      this.line(pieces, size);
    });
    return this;
  }

  png() {
    // 8-bit greyscale (0 black, 255 white): the most widely readable kind of
    // PNG; still tiny because it's only black and white.
    const width = PAPER_DOTS;
    const height = Math.max(1, this.rows.length);
    const raw = Buffer.alloc((width + 1) * height);
    this.rows.forEach((row, y) => {
      const o = y * (width + 1);
      raw[o] = 0; // no filter
      for (let x = 0; x < width; x++) raw[o + 1 + x] = row[x] ? 0 : 255;
    });
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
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
