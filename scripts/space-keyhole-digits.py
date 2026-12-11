# Run from the project folder:  python3 scripts/space-keyhole-digits.py
# (needs fontTools and brotli). Makes components/promos/spaceKeyDigits.js:
# the "2" and the "8" for the home page's space promo card
# (components/promos/SpaceDealCard.js), taken from Red Stone Face Max and
# warped to fit the keyhole they sit in:
#   "2": the plain letter stretched a little wider, to fit the round top
#   "8": squeezed into the bottom part, narrow at the top and wide at the
#        bottom, following the keyhole's slanted sides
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
CX, CY, R_IN = 11, 11, 8.9  # the circle the "2" has to fit in (a gap inside the rim)
TWO_WIDTH = 0.78  # the 2's width vs its height (the font's own 2 is about 0.58)


def two_path():
    """The plain 2, just stretched wider so it fills the round top better,
    sized so it fits inside the circle."""
    polys, _ = outline("2")
    pts = [[((u * 2 - 1) * TWO_WIDTH, v * 2 - 1) for u, v in poly] for poly in polys]
    far = max(math.hypot(x, y) for poly in pts for x, y in poly)
    k = R_IN / far
    return " ".join(
        "M" + " L".join(f"{CX + x * k:.3f} {CY + y * k:.3f}" for x, y in poly) + " Z" for poly in pts
    )


TOP, BOTTOM, PAD = 30.6, 48.0, 1.5  # the "8": between the "+" and the bottom


def side_left(y):
    return 6.77 - (y - 20.5) * (6.77 - 1.8) / (48.4 - 20.5)


def warp_eight(u, v):
    y = TOP + v * (BOTTOM - TOP)
    left = side_left(y) + PAD
    right = 22 - side_left(y) - PAD
    return left + u * (right - left), y


js = [
    "// components/promos/spaceKeyDigits.js",
    "// MADE BY scripts/space-keyhole-digits.py: don't edit by hand, run the script again.",
    "// The keyhole's \"2\" (bulged round) and \"8\" (narrow top, wide bottom), from",
    "// Red Stone Face Max, in the keyhole SVG's units (viewBox 0 0 22 52).",
    f'export const KEY_TWO = "{two_path()}";',
    f'export const KEY_EIGHT = "{path(outline("8")[0], warp_eight)}";',
    "",
]
open("components/promos/spaceKeyDigits.js", "w").write("\n".join(js))
print("saved components/promos/spaceKeyDigits.js")
