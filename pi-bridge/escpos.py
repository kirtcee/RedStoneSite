"""
Epson mode for the Red Stone printer bridge.

DoorDash and Uber Eats know how to talk to Epson receipt printers (the
"ESC/POS" printer language). The Star printer doesn't understand ESC/POS, so
when the bridge pretends to be an Epson (Bluetooth name like "TM-m30III"):

  1. Answers: the apps ask Epson questions ("are you online?", "paper?",
     "what model are you?"). We answer them ourselves, the way a healthy
     Epson TM-m30III does, instead of passing them to the Star.
  2. Translator: everything the app wants printed (text, bold, big letters,
     centring, lines, pictures) is drawn into a black-and-white picture.
  3. When the app cuts the paper (or goes quiet), the picture is printed on the
     Star in its own language (StarPRNT, "Test A") and cut.

Unknown commands are skipped safely (their length is known), and everything is
logged, so new apps can be added by reading the log.
"""
import time
import zlib

DOTS = 576  # 80 mm paper
ROW_BYTES = DOTS // 8

ESC, GS, DLE, FS = 0x1B, 0x1D, 0x10, 0x1C

# What a healthy Epson answers
EPSON_MODEL = b"TM-m30III"
STATUS_REPLIES = {1: 0x16, 2: 0x12, 3: 0x12, 4: 0x12}  # DLE EOT n
ASB_OK = bytes([0x14, 0x00, 0x00, 0x0F])  # automatic status: online, no errors
GS_I_TEXT = {  # GS I n (printer information), text answers start with "_"
    0x41: b"1.00 ESC/POS",  # firmware
    0x42: b"EPSON",  # maker
    0x43: EPSON_MODEL,  # model
    0x44: b"X3RB000001",  # serial
    0x45: b"ANK",  # fonts
}
GS_I_EXTRA = {0x6E: b"0", 0x6F: b"4096", 0x70: b"0"}
GS_I_BYTE = {1: 0x20, 2: 0x02, 3: 0x00, 0x31: 0x20, 0x32: 0x02, 0x33: 0x00}
# GS ( E fn=6 a: "tell me customized setting a" (answered 37 27 a 1F value 00)
# 3 = paper width (6 = 80 mm), others 0 (= default)
CUSTOM_SETTINGS = {3: b"6", 5: b"0", 6: b"0", 11: b"0"}
CLEARED = b"\x37\x25\x00"
READY = b"\x37\x5c\x30\x00"  # answer to DLE DC4 fn=6 (copied from a real TM-m30III)  # answer to DLE DC4 fn=8 "clear the buffer"


# ---------------------------------------------------------------- drawing text
class Fonts:
    """DejaVu Sans Mono (normal + bold), sized like Epson's Font A
    (12 x 24 dots: 48 letters per line) and Font B (9 x 17: 64 per line)."""

    def __init__(self):
        self.ok = False
        try:
            from PIL import ImageFont

            base = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono"
            self.a = ImageFont.truetype(base + ".ttf", 20)
            self.a_bold = ImageFont.truetype(base + "-Bold.ttf", 20)
            self.b = ImageFont.truetype(base + ".ttf", 15)
            self.b_bold = ImageFont.truetype(base + "-Bold.ttf", 15)
            self.ok = True
        except Exception:
            pass


_fonts = None


def fonts():
    global _fonts
    if _fonts is None:
        _fonts = Fonts()
    return _fonts


def text_rows(runs, align):
    """One printed line: runs = [(text, bold, w, h, font_b, underline, invert)]
    -> rows of ROW_BYTES bytes."""
    from PIL import Image, ImageDraw

    f = fonts()
    cell_w, cell_h = (9, 17) if any(r[4] for r in runs) else (12, 24)
    height = max([cell_h * r[3] for r in runs] or [cell_h])
    img = Image.new("1", (DOTS, height), 1)
    x = 0
    pieces = []
    for text, bold, w, h, font_b, underline, invert in runs:
        cw, ch = (9, 17) if font_b else (12, 24)
        font = (f.b_bold if bold else f.b) if font_b else (f.a_bold if bold else f.a)
        piece = Image.new("1", (max(1, cw * len(text)), ch), 0 if invert else 1)
        d = ImageDraw.Draw(piece)
        for i, c in enumerate(text):
            d.text((i * cw, 0), c, font=font, fill=1 if invert else 0)
        if underline:
            d.line([(0, ch - 2), (piece.width, ch - 2)], fill=0, width=1 + (underline > 1))
        if w > 1 or h > 1:
            piece = piece.resize((piece.width * w, piece.height * h))
        pieces.append(piece)
        x += piece.width
    total = min(x, DOTS)
    start = 0 if align == 0 else (DOTS - total) // 2 if align == 1 else DOTS - total
    for piece in pieces:
        img.paste(piece, (start, height - piece.height))
        start += piece.width
    return image_to_rows(img)


def image_to_rows(img):
    """a PIL 1-bit picture (black = 0) -> rows of printer bytes (black = 1)"""
    img = img.convert("1")
    if img.width != DOTS:
        from PIL import Image

        canvas = Image.new("1", (DOTS, img.height), 1)
        canvas.paste(img.crop((0, 0, min(img.width, DOTS), img.height)), (0, 0))
        img = canvas
    data = img.tobytes()  # PIL "1": 1 = white, rows padded to bytes
    rows = []
    for y in range(img.height):
        row = data[y * ROW_BYTES : (y + 1) * ROW_BYTES]
        rows.append(bytes(b ^ 0xFF for b in row))
    return rows


def raster_to_rows(width_bytes, height, data, align=0):
    """an ESC/POS raster picture (1 = black) -> rows ROW_BYTES wide"""
    rows = []
    pad = 0
    if width_bytes < ROW_BYTES:
        pad = 0 if align == 0 else (ROW_BYTES - width_bytes) // 2 if align == 1 else ROW_BYTES - width_bytes
    for y in range(height):
        row = data[y * width_bytes : (y + 1) * width_bytes][:ROW_BYTES]
        row = bytes(pad) + row
        rows.append(row + bytes(ROW_BYTES - len(row)))
    return rows


def blank_rows(n):
    return [bytes(ROW_BYTES)] * max(0, n)


# ---------------------------------------------------------------- the translator
class EpsonTranslator:
    """Fed the app's bytes as they arrive. Returns (answers, finished pages):
    answers go straight back to the app, pages get printed on the Star."""

    def __init__(self, log=lambda what, data=b"": None):
        self.log = log
        self.buf = bytearray()
        self.reset_style()
        self.rows = []  # the picture so far
        self.line = []  # text runs on the current line
        self.stored = None  # GS ( L stored picture
        self.last_data = time.monotonic()

    def reset_style(self):
        self.bold = False
        self.w = self.h = 1
        self.font_b = False
        self.underline = 0
        self.invert = False
        self.align = 0
        self.line_gap = 30  # default line spacing (dots)

    # -------- text
    def _add_char(self, ch):
        style = (self.bold, self.w, self.h, self.font_b, self.underline, self.invert)
        if self.line and self.line[-1][1:] == style:
            t = self.line[-1]
            self.line[-1] = (t[0] + ch,) + style
        else:
            self.line.append((ch,) + style)

    def _end_line(self, extra_feed=0):
        if self.line:
            if fonts().ok:
                rows = text_rows(self.line, self.align)
            else:  # no font: at least leave room
                rows = blank_rows(24)
            self.rows += rows
            self.rows += blank_rows(max(self.line_gap - len(rows), 4))
        else:
            self.rows += blank_rows(self.line_gap)
        self.line = []
        if extra_feed:
            self.rows += blank_rows(extra_feed)

    def _flush_page(self):
        if self.line:
            self._end_line()
        if any(any(r) for r in self.rows):
            page = self.rows
            self.rows = []
            return page
        self.rows = []
        return None

    def take_page_if_idle(self, idle_s=2.0):
        """the app went quiet without cutting: print what we have"""
        if (self.rows or self.line) and time.monotonic() - self.last_data > idle_s:
            return self._flush_page()
        return None

    # -------- bytes in
    def feed(self, data):
        self.buf += data
        self.last_data = time.monotonic()
        answers = bytearray()
        pages = []
        b = self.buf
        i = 0
        n = len(b)

        def need(k):  # are k more bytes there?
            return i + k <= n

        while i < n:
            c = b[i]
            start = i
            if c == 0x0A:  # LF: print the line
                self._end_line()
                i += 1
            elif c == 0x0D:  # CR: ignore
                i += 1
            elif c == 0x09:  # tab
                for _ in range(8 - (sum(len(r[0]) for r in self.line) % 8)):
                    self._add_char(" ")
                i += 1
            elif c == 0x0C:  # form feed: end of page
                p = self._flush_page()
                if p:
                    pages.append(p)
                i += 1
            elif c == DLE:
                if not need(2):
                    break
                cmd = b[i + 1]
                if cmd == 0x04:  # DLE EOT n: status question
                    if not need(3):
                        break
                    k = b[i + 2]
                    if k in (7, 8, 18):  # these have one more byte (a)
                        if not need(4):
                            break
                        answers.append(0x12)
                        self.log(f"answered status question {k}/{b[i + 3]}")
                        i += 4
                    else:
                        answers.append(STATUS_REPLIES.get(k, 0x12))
                        self.log(f"answered status question {k}")
                        i += 3
                elif cmd == 0x05:  # DLE ENQ n
                    i += 3 if need(3) else n
                elif cmd == 0x14:  # DLE DC4 fn ...: real-time requests
                    if not need(3):
                        break
                    fn = b[i + 2]
                    # fn 8 = clear buffer (+ 1 3 20 1 6 2 8); fn 6 = DoorDash's
                    # "ready to print?" (+ 4 0 1 3 20 1 6 2 8), answered 37 5C 30 00
                    size = 10 if fn == 8 else 12 if fn == 6 else 5
                    if not need(size):
                        break
                    if fn == 8:  # clear everything not yet printed, then confirm
                        self.rows, self.line = [], []
                        answers += CLEARED
                        self.log("answered clear-buffer")
                    elif fn == 6:
                        answers += READY
                        self.log("answered ready-to-print")
                    i += size
                else:
                    i += 2
            elif c == ESC:
                if not need(2):
                    break
                cmd = b[i + 1]
                one = {0x21, 0x45, 0x2D, 0x61, 0x64, 0x4A, 0x74, 0x52, 0x4D, 0x33, 0x20, 0x47, 0x56, 0x7B, 0x3D, 0x72, 0x25, 0x55, 0x2E, 0x4C, 0x53, 0x54, 0x63, 0x69, 0x6D}
                if cmd == 0x40:  # ESC @ initialize
                    self.reset_style()
                    i += 2
                elif cmd in (0x69, 0x6D):  # ESC i / ESC m: cut
                    p = self._flush_page()
                    if p:
                        pages.append(p)
                    i += 2
                elif cmd == 0x32:  # ESC 2 default spacing
                    self.line_gap = 30
                    i += 2
                elif cmd == 0x24 or cmd == 0x5C:  # ESC $ / ESC \ positions
                    i += 4 if need(4) else n
                elif cmd == 0x70:  # ESC p drawer pulse
                    i += 5 if need(5) else n
                elif cmd == 0x63:  # ESC c 3/4/5 n
                    i += 4 if need(4) else n
                elif cmd == 0x2A:  # ESC * m nL nH data: bit image (one band)
                    if not need(5):
                        break
                    m, nl, nh = b[i + 2], b[i + 3], b[i + 4]
                    cols = nl + nh * 256
                    per = 3 if m in (32, 33) else 1
                    if not need(5 + cols * per):
                        break
                    self._bit_image(bytes(b[i + 5 : i + 5 + cols * per]), cols, per, m)
                    i += 5 + cols * per
                elif cmd == 0x26:  # ESC & user characters (skip)
                    i += 2
                elif cmd in one:
                    if not need(3):
                        break
                    v = b[i + 2]
                    if cmd == 0x21:  # ESC ! n: print mode
                        self.font_b = bool(v & 1)
                        self.bold = bool(v & 8)
                        self.h = 2 if v & 16 else 1
                        self.w = 2 if v & 32 else 1
                        self.underline = 1 if v & 128 else 0
                    elif cmd == 0x45:
                        self.bold = bool(v & 1)
                    elif cmd == 0x2D:
                        self.underline = v & 3 if v < 3 else v - 48
                    elif cmd == 0x61:
                        self.align = v % 48 if v >= 48 else v
                    elif cmd == 0x64:  # ESC d n: print and feed n lines
                        self._end_line()
                        self.rows += blank_rows(self.line_gap * max(0, v - 1))
                    elif cmd == 0x4A:  # ESC J n: print and feed n dots
                        self._end_line()
                        self.rows += blank_rows(v)
                    elif cmd == 0x33:
                        self.line_gap = max(v, 1)
                    elif cmd == 0x4D:
                        self.font_b = bool(v & 1)
                    i += 3
                else:
                    self.log(f"skipped ESC {cmd:#04x}")
                    i += 2
            elif c == GS:
                if not need(2):
                    break
                cmd = b[i + 1]
                if cmd == 0x56:  # GS V m [n]: cut
                    if not need(3):
                        break
                    m = b[i + 2]
                    size = 4 if m in (65, 66, 97, 98, 103, 104) else 3
                    if not need(size):
                        break
                    p = self._flush_page()
                    if p:
                        pages.append(p)
                    i += size
                elif cmd == 0x76:  # GS v 0 m xL xH yL yH data: raster picture
                    if not need(8):
                        break
                    xb = b[i + 4] + b[i + 5] * 256
                    yd = b[i + 6] + b[i + 7] * 256
                    if not need(8 + xb * yd):
                        break
                    if self.line:
                        self._end_line()
                    self.rows += raster_to_rows(xb, yd, bytes(b[i + 8 : i + 8 + xb * yd]), self.align)
                    i += 8 + xb * yd
                elif cmd == 0x28:  # GS ( X pL pH ...: length-prefixed functions
                    if not need(5):
                        break
                    fn = b[i + 2]
                    plen = b[i + 3] + b[i + 4] * 256
                    if not need(5 + plen):
                        break
                    body = bytes(b[i + 5 : i + 5 + plen])
                    self._gs_paren(fn, body, answers, pages)
                    i += 5 + plen
                elif cmd == 0x38:  # GS 8 L p1-p4 m fn ...: big graphics
                    if not need(7):
                        break
                    plen = b[i + 3] + (b[i + 4] << 8) + (b[i + 5] << 16) + (b[i + 6] << 24)
                    if not need(7 + plen):
                        break
                    self._gs_paren(0x4C, bytes(b[i + 7 : i + 7 + plen]), answers, pages)
                    i += 7 + plen
                elif cmd == 0x49:  # GS I n: printer information
                    if not need(3):
                        break
                    k = b[i + 2]
                    if k in GS_I_TEXT:
                        answers += b"_" + GS_I_TEXT[k] + b"\x00"
                    elif k == 0x6E:  # copied from a real TM-m30III
                        answers += b"\x3d\x6e\x00"
                    elif k >= 0x40:  # other information questions: text answer
                        answers += b"_" + GS_I_EXTRA.get(k, b"") + b"\x00"
                    else:
                        answers.append(GS_I_BYTE.get(k, 0x00))
                    self.log(f"answered printer info {k:#04x}")
                    i += 3
                elif cmd == 0x61:  # GS a n: automatic status on/off
                    if not need(3):
                        break
                    if b[i + 2]:
                        answers += ASB_OK
                    self.log("answered automatic status")
                    i += 3
                elif cmd == 0x72:  # GS r n: transmit status
                    if not need(3):
                        break
                    answers.append(0x00)
                    i += 3
                elif cmd == 0x21:  # GS ! n: character size
                    if not need(3):
                        break
                    v = b[i + 2]
                    self.w = min(((v >> 4) & 7) + 1, 4)
                    self.h = min((v & 7) + 1, 4)
                    i += 3
                elif cmd == 0x42:  # GS B n: white on black
                    if not need(3):
                        break
                    self.invert = bool(b[i + 2] & 1)
                    i += 3
                elif cmd in (0x4C, 0x57, 0x50, 0x24, 0x5C):  # 2-byte parameters
                    i += 4 if need(4) else n
                elif cmd == 0x6B:  # GS k: barcode (skipped)
                    if not need(3):
                        break
                    m = b[i + 2]
                    if m <= 6:
                        j = i + 3
                        while j < n and b[j] != 0:
                            j += 1
                        if j >= n:
                            break
                        i = j + 1
                    else:
                        if not need(4):
                            break
                        i += 4 + b[i + 3]
                    self.log("skipped a barcode")
                elif cmd == 0x2A:  # GS * x y data (download picture, skip)
                    if not need(4):
                        break
                    size = b[i + 2] * b[i + 3] * 8
                    i += 4 + size if need(4 + size) else n
                else:  # GS + one byte (GS H, GS h, GS w, GS f, GS /, GS T, GS b...)
                    i += 3 if need(3) else n
            elif c == FS:
                if not need(2):
                    break
                cmd = b[i + 1]
                if cmd == 0x28:  # FS ( X pL pH ...
                    if not need(5):
                        break
                    plen = b[i + 3] + b[i + 4] * 256
                    i += 5 + plen if need(5 + plen) else n
                elif cmd in (0x26, 0x2E):  # FS & / FS . (kanji on/off)
                    i += 2
                elif cmd == 0x70:  # FS p n m (stored logo)
                    i += 4 if need(4) else n
                else:
                    i += 3 if need(3) else n
            elif c >= 0x20:
                self._add_char(bytes([c]).decode("cp437", "replace"))
                i += 1
            else:
                i += 1  # other control bytes
            if i == start:  # safety: never get stuck
                i += 1
        del self.buf[:i]
        return bytes(answers), pages

    def _gs_paren(self, fn, body, answers, pages):
        if fn == 0x4C and len(body) >= 2:  # GS ( L graphics
            m, f = body[0], body[1]
            if f in (0x70, 0x71) and len(body) >= 10:  # store raster picture
                xd = body[6] + body[7] * 256
                yd = body[8] + body[9] * 256
                xb = (xd + 7) // 8
                data = body[10:]
                if body[2] == 0x31:  # compressed picture (zlib), as DoorDash sends
                    try:
                        data = zlib.decompress(data)
                    except Exception as e:
                        self.log(f"couldn't unzip a picture: {e}")
                        data = b""
                self.stored = (xb, yd, data[: xb * yd])
                self.log(f"picture {xd} x {yd} dots")
            elif f in (0x32, 0x02):  # print the stored picture
                if self.stored:
                    if self.line:
                        self._end_line()
                    self.rows += raster_to_rows(*self.stored, self.align)
            elif f == 0x30:  # "how much room do you have?"
                answers += b"\x37\x30\x00"
        elif fn == 0x48 and len(body) >= 6:  # GS ( H: "tell me when you've printed this far"
            page = self._flush_page()  # the end of a job: print it now
            if page:
                pages.append(page)
            answers += b"\x37\x22" + body[2:6] + b"\x00"  # job number, like the real printer
            self.log("answered job done")
        elif fn == 0x45 and body:  # GS ( E: user settings
            f = body[0]
            if f == 6 and len(body) >= 2:  # "tell me customized setting a"
                a = body[1]
                # the setting number is written as text ("3", "11"), like the real printer
                answers += b"\x37\x27" + str(a).encode() + b"\x1f" + CUSTOM_SETTINGS.get(a, b"0") + b"\x00"
                self.log(f"answered setting {a}")
            elif f == 4 and len(body) >= 2:  # "tell me memory switch a"
                answers += b"\x37\x21" + b"0" * 8 + b"\x00"
                self.log("answered memory switch")
        elif fn == 0x6B:  # GS ( k: QR code etc. (skipped)
            self.log("skipped a QR code")

    def _bit_image(self, data, cols, per, m):
        """ESC * : a band of vertical dot columns (8 or 24 dots tall)"""
        dots = per * 8
        double = m in (0, 32)  # 'half density' modes are stretched sideways
        width = min(cols * (2 if double else 1), DOTS)
        band = [bytearray(ROW_BYTES) for _ in range(dots)]
        for col in range(cols):
            for byte_i in range(per):
                v = data[col * per + byte_i]
                for bit in range(8):
                    if v & (0x80 >> bit):
                        y = byte_i * 8 + bit
                        xs = [col * 2, col * 2 + 1] if double else [col]
                        for x in xs:
                            if x < width:
                                band[y][x // 8] |= 0x80 >> (x % 8)
        if self.line:
            self._end_line()
        self.rows += [bytes(r) for r in band]


# ---------------------------------------------------------------- Star output
def star_page(rows, cut=True):
    """a picture -> StarPRNT (the printer language that printed "Test A")"""
    out = bytearray(b"\x1b\x40")
    chunk = 512  # print tall pictures in pieces
    for k in range(0, len(rows), chunk):
        part = rows[k : k + chunk]
        h = len(part)
        out += b"\x1b\x1d\x53\x01" + bytes([ROW_BYTES, 0, h & 0xFF, h >> 8, 0]) + b"".join(part)
    out += b"\n\n\n"
    if cut:
        out += b"\x1b\x64\x02"
    return bytes(out)
