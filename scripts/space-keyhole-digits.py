# Run from the project folder:  python3 scripts/space-keyhole-digits.py
# (needs fontTools and brotli). Makes components/promos/spaceKeyDigits.js:
# the "2" and the "8" for the home page's space promo card
# (components/promos/SpaceDealCard.js), taken from Red Stone Face Max and
# warped to fit the keyhole they sit in:
#   "8": in the round top, squashed down and widened, its outside rounded a
#        little toward the circle
#   "2": in the bottom part, narrow at the top with its foot flaring out
#        along the keyhole's slanted sides
# Coordinates are the keyhole SVG's own units (viewBox 0 0 22 52), so these
# numbers must change together with the keyhole path in SpaceDealCard.js.
import math
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen

FONT = "public/fonts/RedStoneFace-ExtraBlack.woff2"
STEPS = 14  # points per curve piece


class PolyPen(BasePen):
    """outline -> list of closed polylines (curves sampled into points)"""

    def __init__(self, glyphset):
        super().__init__(glyphset)
        self.polys, self.cur = [], []

    def _moveTo(self, p):
        self.cur = [p]

    def _lineTo(self, p):
        # straight edges in small steps too, so a warp can bend them
        p0 = self.cur[-1]
        n = max(1, int(math.hypot(p[0] - p0[0], p[1] - p0[1]) / 12))
        for i in range(1, n + 1):
            t = i / n
            self.cur.append((p0[0] + (p[0] - p0[0]) * t, p0[1] + (p[1] - p0[1]) * t))

    def _qCurveToOne(self, p1, p2):
        p0 = self.cur[-1]
        for i in range(1, STEPS + 1):
            t = i / STEPS
            a, b, c = (1 - t) ** 2, 2 * (1 - t) * t, t * t
            self.cur.append((a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]))

    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for i in range(1, STEPS + 1):
            t = i / STEPS
            a, b, c, d = (1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3
            self.cur.append(
                (a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1])
            )

    def _closePath(self):
        if self.cur:
            self.polys.append(self.cur)
        self.cur = []

    _endPath = _closePath


font = TTFont(FONT)
gs = font.getGlyphSet()
cmap = font.getBestCmap()


def outline(ch):
    pen = PolyPen(gs)
    gs[cmap[ord(ch)]].draw(pen)
    pts = [p for poly in pen.polys for p in poly]
    x0, x1 = min(p[0] for p in pts), max(p[0] for p in pts)
    y0, y1 = min(p[1] for p in pts), max(p[1] for p in pts)
    # u, v in 0..1 across the glyph's box (v = 0 at the top), and its width/height
    polys = [[((x - x0) / (x1 - x0), (y1 - y) / (y1 - y0)) for x, y in poly] for poly in pen.polys]
    return polys, (x1 - x0) / (y1 - y0)


def path(polys, warp):
    out = []
    for poly in polys:
        pts = [warp(u, v) for u, v in poly]
        out.append("M" + " L".join(f"{x:.3f} {y:.3f}" for x, y in pts) + " Z")
    return " ".join(out)


# keyhole (must match SpaceDealCard.js): circle centre (11, 11) radius 10.4;
# sides run from (6.77, 20.5) / (15.23, 20.5) down to (1.8, 48.4) / (20.2, 48.4)
CX, CY, R_IN = 11, 11.1, 8.1  # the circle the "8" fits in (an even gap inside the rim)
EIGHT_WIDTH = 0.86  # the 8's width vs its height: squashed down and widened (the font's own is about 0.6)
ROUND = 0.25  # a little of a square-to-circle warp, so its outside follows the circle


def eight_path():
    """The 8 in the round top: compressed vertically, widened, outer edge
    rounded a little toward the circle, counters kept open."""
    polys, _ = outline("8")

    def fit(u, v):
        x, y = (u * 2 - 1) * EIGHT_WIDTH, v * 2 - 1
        dx = x * math.sqrt(max(0, 1 - y * y / 2))
        dy = y * math.sqrt(max(0, 1 - x * x / 2))
        return x + (dx - x) * ROUND, y + (dy - y) * ROUND

    pts = [[fit(u, v) for u, v in poly] for poly in polys]
    far = max(math.hypot(x, y) for poly in pts for x, y in poly)
    k = R_IN / far
    return " ".join(
        "M" + " L".join(f"{CX + x * k:.3f} {CY + y * k:.3f}" for x, y in poly) + " Z" for poly in pts
    )


TOP, BOTTOM = 30.4, 48.0  # the "2": between the "+" and the bottom
PAD_TOP, PAD_FOOT = 2.0, 1.1  # gap to the sides: a narrower top, a foot about 7% wider


def side_left(y):
    return 6.77 - (y - 20.5) * (6.77 - 1.8) / (48.4 - 20.5)


def warp_two(u, v):
    """narrow at the top, the foot flaring with the keyhole's sides; straight
    lines (the diagonal, the foot) stay straight across each row"""
    y = TOP + v * (BOTTOM - TOP)
    pad = PAD_TOP + (PAD_FOOT - PAD_TOP) * v
    left = side_left(y) + pad
    right = 22 - side_left(y) - pad
    return left + u * (right - left), y


js = [
    "// components/promos/spaceKeyDigits.js",
    "// MADE BY scripts/space-keyhole-digits.py: don't edit by hand, run the script again.",
    "// The keyhole's \"8\" (squashed and widened into the round top) and \"2\"",
    "// (narrow top, foot flaring with the sides), from Red Stone Face Max, in the",
    "// keyhole's units (its top-left corner is 0 0; it is 22 wide and 52 tall).",
    f'export const KEY_EIGHT = "{eight_path()}";',
    f'export const KEY_TWO = "{path(outline("2")[0], warp_two)}";',
    "",
]
open("components/promos/spaceKeyDigits.js", "w").write("\n".join(js))
print("saved components/promos/spaceKeyDigits.js")
