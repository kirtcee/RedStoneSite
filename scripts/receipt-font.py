# Run from the project folder:  python3 scripts/receipt-font.py
# (needs Pillow and the Inter font: apt install fonts-inter). Makes
# utils/receiptFont.js: the letters the kitchen ticket is drawn with
# (utils/receiptImage.js), pre-drawn in a few sizes and two weights as tiny
# black-and-white pictures, so the server can build ticket images without
# any extra software.
# Font: Inter (free to use and share; SIL Open Font License), a clean
# receipt-style font like the one on DoorDash's tickets. Medium is used as
# the regular weight because thin lines fade on thermal paper.
import base64
from PIL import Image, ImageDraw, ImageFont

DIR = "/usr/share/fonts/opentype/inter/"
WEIGHTS = {"": DIR + "Inter-Medium.otf", "b": DIR + "Inter-Bold.otf"}
# name -> pixel size. The paper is 576 dots wide (72 mm at 203 dpi).
SIZES = {"sm": 22, "md": 28, "lg": 36, "xl": 48}
# plain ASCII plus a few common extras; anything else is swapped for these
CHARS = [chr(c) for c in range(32, 127)] + list("×éèêëàâçôöüûîïñÉ°’‘“”–—•…½¼")

out = [
    "// utils/receiptFont.js",
    "// MADE BY scripts/receipt-font.py: don't edit by hand, run the script again.",
    "// Pre-drawn letters (Inter Medium and Bold) for the kitchen ticket image",
    "// (utils/receiptImage.js). For each font: box width bw and height h in",
    "// pixels, the letters in `chars`, each letter's advance width in `adv`,",
    "// and all letter boxes one after another, each row packed into bytes",
    "// (1 = black, first pixel in the highest bit).",
    "export const RECEIPT_FONT = {",
]
for size, px in SIZES.items():
    for wkey, path in WEIGHTS.items():
        font = ImageFont.truetype(path, px)
        ascent, descent = font.getmetrics()
        h = ascent + descent
        lead = 2  # room for letters that start a little left of their spot
        adv = [round(font.getlength(ch)) for ch in CHARS]
        bw = max(font.getbbox(ch)[2] for ch in CHARS) + lead + 2
        row_bytes = (bw + 7) // 8
        data = bytearray()
        for ch in CHARS:
            im = Image.new("L", (bw, h), 255)
            ImageDraw.Draw(im).text((lead, 0), ch, font=font, fill=0)
            p = im.load()
            for y in range(h):
                row = bytearray(row_bytes)
                for x in range(bw):
                    if p[x, y] < 140:
                        row[x // 8] |= 0x80 >> (x % 8)
                data += row
        b64 = base64.b64encode(bytes(data)).decode()
        name = size + wkey
        out.append(
            f'  {name}: {{ bw: {bw}, h: {h}, lead: {lead}, chars: {repr("".join(CHARS))}, '
            f'adv: [{",".join(map(str, adv))}], data: "{b64}" }},'
        )
        print(name, px, "->", bw, "x", h)
out.append("};")
open("utils/receiptFont.js", "w", encoding="utf-8").write("\n".join(out) + "\n")
print("saved utils/receiptFont.js")
