# Run from the project folder:  python3 scripts/receipt-font.py
# (needs Pillow). Makes utils/receiptFont.js: the letters the kitchen ticket
# is drawn with (utils/receiptImage.js), pre-drawn in a few sizes as tiny
# black-and-white pictures, so the server can build ticket images without
# any extra software.
# Font: DejaVu Sans Mono Bold (free to use and share; Bitstream Vera licence).
# A monospaced font, so every letter is the same width and lines wrap simply.
import base64
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
# name -> pixel size. The paper is 576 dots wide (72 mm at 203 dpi).
SIZES = {"sm": 22, "md": 27, "lg": 38, "xl": 56}
CHARS = [chr(c) for c in range(32, 127)]  # plain ASCII; other letters are swapped for these

out = [
    "// utils/receiptFont.js",
    "// MADE BY scripts/receipt-font.py: don't edit by hand, run the script again.",
    "// Pre-drawn letters (DejaVu Sans Mono Bold) for the kitchen ticket image",
    "// (utils/receiptImage.js). For each size: w x h pixels per letter, and the",
    "// letters ' ' to '~' one after another, each row packed into bytes",
    "// (1 = black, first pixel in the highest bit).",
    "export const RECEIPT_FONT = {",
]
for name, px in SIZES.items():
    font = ImageFont.truetype(FONT, px)
    ascent, descent = font.getmetrics()
    w = round(font.getlength("M"))
    h = ascent + descent
    row_bytes = (w + 7) // 8
    data = bytearray()
    for ch in CHARS:
        im = Image.new("L", (w, h), 255)
        ImageDraw.Draw(im).text((0, 0), ch, font=font, fill=0)
        px_ = im.load()
        for y in range(h):
            row = bytearray(row_bytes)
            for x in range(w):
                if px_[x, y] < 128:
                    row[x // 8] |= 0x80 >> (x % 8)
            data += row
    b64 = base64.b64encode(bytes(data)).decode()
    out.append(f'  {name}: {{ w: {w}, h: {h}, data: "{b64}" }},')
    print(name, px, "->", w, "x", h, f"({576 // w} letters per line)")
out.append("};")
open("utils/receiptFont.js", "w").write("\n".join(out) + "\n")
print("saved utils/receiptFont.js")
