# Run from the project folder:  python3 scripts/space-keyhole-digits.py
# (needs fontTools, brotli and shapely: pip install shapely). Makes components/promos/spaceKeyDigits.js:
# the "2" and the "8" for the home page's space promo card
# (components/promos/SpaceDealCard.js), taken from Red Stone Face Max and
# warped to fit the keyhole they sit in:
#   "2": flat, like a number on a round badge: drawn big and wide, and
#        wherever it would go past the circle its edge follows the circle
#   "8": squeezed into the bottom part, narrow at the top and wide at the
#        bottom, following the keyhole's slanted sides
# Coordinates are the keyhole SVG's own units (viewBox 0 0 22 46), so these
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
# sides run from (6.77, 20.5) / (15.23, 20.5) down to (2.2, 42.4) / (19.8, 42.4)
CX, CY, R_IN = 11, 11, 8.9  # the circle the "2" is trimmed to (a gap inside the rim)
TWO_SIZE, TWO_WIDTH = 1.02, 0.85  # the 2's half height vs that circle, and its width vs its height


def two_path():
    """Flat 2D, like a number on a round badge: the 2 is drawn big and wide,
    and wherever it would go past the circle, its edge follows the circle."""
    from shapely.geometry import Point, Polygon
    from shapely.ops import unary_union

    polys, _ = outline("2")
    hh = TWO_SIZE * R_IN
    hw = hh * TWO_WIDTH
    shape = unary_union([Polygon([(CX + (u * 2 - 1) * hw, CY + (v * 2 - 1) * hh) for u, v in poly]).buffer(0) for poly in polys])
    shape = shape.intersection(Point(CX, CY).buffer(R_IN, 256))
    out = []
    for pg in getattr(shape, "geoms", [shape]):
        for ring in [pg.exterior, *pg.interiors]:
            out.append("M" + " L".join(f"{x:.3f} {y:.3f}" for x, y in list(ring.coords)[:-1]) + " Z")
    return " ".join(out)


TOP, BOTTOM, PAD = 28.6, 42.2, 1.5  # the "8": between the "+" and the bottom


def side_left(y):
    return 6.77 - (y - 20.5) * (6.77 - 2.2) / (42.4 - 20.5)


def warp_eight(u, v):
    y = TOP + v * (BOTTOM - TOP)
    left = side_left(y) + PAD
    right = 22 - side_left(y) - PAD
    return left + u * (right - left), y


js = [
    "// components/promos/spaceKeyDigits.js",
    "// MADE BY scripts/space-keyhole-digits.py: don't edit by hand, run the script again.",
    "// The keyhole's \"2\" (bulged round) and \"8\" (narrow top, wide bottom), from",
    "// Red Stone Face Max, in the keyhole SVG's units (viewBox 0 0 22 46).",
    f'export const KEY_TWO = "{two_path()}";',
    f'export const KEY_EIGHT = "{path(outline("8")[0], warp_eight)}";',
    "",
]
open("components/promos/spaceKeyDigits.js", "w").write("\n".join(js))
print("saved components/promos/spaceKeyDigits.js")
