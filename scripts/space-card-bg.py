# Run from the project folder:  python3 scripts/space-card-bg.py
# (needs Pillow, numpy, scipy). Makes the background of the home page's
# "2 Medium Pizzas + 8 Wings" card (components/promos/SpaceDealCard.js):
# public/images/promos/space-bg.webp
#
# Art direction ("Cosmic Pizza" brief): a textured galaxy instead of a
# smooth gradient (nebula clouds, hundreds of stars of different
# brightness, some areas nearly black, film grain) and a realistic planet
# along the bottom instead of a flat curve (visible terrain in iridescent
# green / blue / pink, atmospheric glow, a bright white line on the
# horizon). Palette: #05050C #241044 #6831A6 #F04AC4 #42DFFF #76FF41 #E5E9F5
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

W, H = 1600, 1192  # the card is about 4:3
rng = np.random.default_rng(29)


def fbm(h, w, octaves=6, base=4, seed=0):
    """Fractal noise in 0..1 (sum of smoothed random layers)."""
    r = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cells = base * 2 ** o
        small = r.random((cells, int(cells * w / h) + 1))
        big = ndimage.zoom(small, (h / small.shape[0], w / small.shape[1]), order=3)[:h, :w]
        out += big * amp
        total += amp
        amp *= 0.55
    out /= total
    return (out - out.min()) / (out.max() - out.min())


def hexrgb(h):
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=float)


BLACK, DEEP, PURPLE, PINK, CYAN, GREEN, WHITE = map(
    hexrgb, ["#05050C", "#241044", "#6831A6", "#F04AC4", "#42DFFF", "#76FF41", "#E5E9F5"]
)
yy, xx = np.mgrid[0:H, 0:W].astype(float)

# ---- galaxy ----
n1 = fbm(H, W, 7, 3, seed=1)
n2 = fbm(H, W, 6, 4, seed=2)
n3 = fbm(H, W, 5, 5, seed=3)
img = np.zeros((H, W, 3)) + BLACK
# nebula: purple clouds, darker lanes, pink and cyan wisps; top-left stays near black
cloud = np.clip((n1 - 0.42) * 2.2, 0, 1) ** 1.6
cloud *= np.clip(0.35 + xx / W * 0.9, 0, 1) * np.clip(1.15 - yy / H * 0.4, 0, 1)
img += cloud[..., None] * (DEEP - BLACK) * 1.6
img += (np.clip((n1 - 0.58) * 3.0, 0, 1) ** 2)[..., None] * (PURPLE - BLACK) * 0.9
pinkw = np.clip((n2 - 0.62) * 3.5, 0, 1) ** 2 * cloud
img += pinkw[..., None] * (PINK - BLACK) * 0.55
cyanw = np.clip((n3 - 0.66) * 3.5, 0, 1) ** 2 * cloud
img += cyanw[..., None] * (CYAN - BLACK) * 0.35
dust = np.clip((0.45 - n2) * 3, 0, 1)  # dark dust lanes
img *= (1 - 0.6 * dust)[..., None]

# ---- stars: hundreds, varied brightness; a few with four-point sparkles ----
stars = np.zeros((H, W))
for _ in range(900):
    x, y = rng.integers(0, W), rng.integers(0, H)
    stars[y, x] = rng.random() ** 3 * 1.0 + 0.08
stars = ndimage.gaussian_filter(stars, 0.7) * 6
img += np.clip(stars, 0, 1)[..., None] * WHITE
for _ in range(14):  # brighter stars with a soft glow and a cross
    x, y = rng.integers(40, W - 40), rng.integers(20, int(H * 0.6))
    s = rng.uniform(0.5, 1.0)
    d2 = (xx - x) ** 2 + (yy - y) ** 2
    glow = np.exp(-d2 / (2 * (6 * s) ** 2)) * 0.9 + np.exp(-d2 / (2 * (22 * s) ** 2)) * 0.15
    cross = (np.exp(-((yy - y) ** 2) / 2.0) * np.exp(-np.abs(xx - x) / (26 * s)) + np.exp(-((xx - x) ** 2) / 2.0) * np.exp(-np.abs(yy - y) / (26 * s))) * 0.8
    tint = [WHITE, CYAN, PINK][rng.integers(0, 3)]
    img += (glow + cross)[..., None] * (0.7 * WHITE + 0.3 * tint)

# ---- planet: big sphere rising from the bottom ----
cx, cy, R = W * 0.6, H * 0.6 + W * 1.3, W * 1.3
dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
inside = dist <= R
depth = np.clip((R - dist) / (H * 0.45), 0, 1)  # 0 at the horizon, 1 deep inside
# terrain: stretched noise for continents and swirls, coloured like an iridescent film
t1 = fbm(H, W, 7, 6, seed=7)
t2 = fbm(H, W, 6, 10, seed=8)
terr = ndimage.map_coordinates(t1, [np.clip(yy + (t2 - 0.5) * 120, 0, H - 1), np.clip(xx + (t2 - 0.5) * 220, 0, W - 1)], order=1)
hue = (terr * 1.6 + xx / W * 0.6 + depth * 0.4) % 1.0
stops = [DEEP, PURPLE, PINK, CYAN, GREEN, CYAN, PURPLE, DEEP]
pos = hue * (len(stops) - 1)
i0 = np.floor(pos).astype(int).clip(0, len(stops) - 2)
f = (pos - i0)[..., None]
pal = np.array(stops)
surf = pal[i0] * (1 - f) + pal[i0 + 1] * f
light = np.clip(1.1 - depth * 1.9, 0.1, 1.0) * (0.5 + terr * 0.6)  # lit near the horizon, darker below (room for text)
shade = np.clip(0.35 + (xx / W) * 0.9, 0.3, 1.1)  # light comes from the right, under the UFO
surf = surf * (light * shade)[..., None]
# fine surface detail (craters/ridges)
ridges = np.abs(ndimage.sobel(ndimage.gaussian_filter(t2, 1.2)))
surf += (ridges / (ridges.max() + 1e-6) * 60)[..., None] * (depth > 0.02)[..., None]
img = np.where(inside[..., None], surf, img)
# atmosphere: glow outside the rim, bright white line exactly on it
edge = dist - R
atmo = np.exp(-np.clip(edge, 0, None) / 38) * (edge > 0)
img += atmo[..., None] * (0.55 * CYAN + 0.45 * PURPLE) * 0.75
rim = np.exp(-(edge ** 2) / (2 * 3.2 ** 2))
img += rim[..., None] * WHITE * 1.4 * np.clip(0.35 + xx / W, 0, 1.2)[..., None]
inner = np.exp(-np.clip(-edge, 0, None) / 30) * inside
img += inner[..., None] * (0.6 * WHITE + 0.4 * GREEN) * 0.45

# ---- film grain and a soft vignette ----
img += rng.normal(0, 7, (H, W, 1))
vig = 1 - 0.45 * (((xx - W / 2) / (W * 0.75)) ** 2 + ((yy - H / 2) / (H * 0.75)) ** 2)
img *= np.clip(vig, 0.4, 1)[..., None]

out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
out.save("public/images/promos/space-bg.webp", "WEBP", quality=82, method=6)
print("saved public/images/promos/space-bg.webp", out.size)

# ---- extras for the card (second art-direction pass) ----
# brushed-metal streaks for the UFO disc (grey, horizontal, tileable-ish)
bw, bh = 800, 200
streak = rng.normal(0, 1, (bh, bw))
streak = ndimage.gaussian_filter(streak, (0.6, 40))  # long horizontal brush lines
streak = (streak - streak.min()) / (streak.max() - streak.min())
metal = (110 + streak * 120).astype(np.uint8)
Image.fromarray(metal, "L").save("public/images/promos/brushed-metal.webp", "WEBP", quality=80)
# film grain tile (grey noise, blended on top of the whole card)
g = np.clip(128 + rng.normal(0, 38, (256, 256)), 0, 255).astype(np.uint8)
Image.fromarray(g, "L").save("public/images/promos/grain.png", optimize=True)
print("saved brushed-metal.webp and grain.png")
