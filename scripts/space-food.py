# Run from the project folder:  python3 scripts/space-food.py
# (needs Pillow, numpy, scipy). Makes public/images/promos/space-food.webp,
# the food stack in the 2 Medium + 8 Wings card (components/promos/
# SpaceDealCard.js), warped to look sucked up the tractor beam:
#   1. lay out the back pizza, front pizza and wings plate exactly as the
#      card used to (same sizes, positions and small rotations)
#   2. turn the picture so the beam runs straight up and down (the beam is
#      tilted TILT degrees, same as --tilt in the card)
#   3. warp it like the beam's cone: each row is narrowed around the beam's
#      centre line, more the higher it is (TOP_WIDTH at the top, full width
#      at the bottom), and the top is squashed (SQUASH > 1), so things
#      stretch toward the saucer
#   4. turn it back.
# Change TOP_WIDTH / SQUASH and run again to make the effect stronger or softer.
import numpy as np
from PIL import Image
from scipy import ndimage

PUB = "public/images"
TILT = 7.0        # degrees, = --tilt in SpaceDealCard.js
TOP_WIDTH = 0.55  # width of the top row compared with the bottom row
SQUASH = 1.3      # >1 squeezes the top of the stack toward the saucer

U = 30                      # pixels per cqw
W, H = 37 * U, 38 * U       # the card's food box: 37cqw x 38cqw


def load(path, width):
    im = Image.open(f"{PUB}/{path}").convert("RGBA")
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())
    return im.resize((round(width), round(im.height * width / im.width)), Image.LANCZOS)


def put(canvas, im, left, top, deg):
    # CSS rotate(deg) is clockwise around the element's centre
    r = im.rotate(-deg, resample=Image.BICUBIC, expand=True)
    cx, cy = left + im.width / 2, top + im.height / 2
    canvas.alpha_composite(r, (round(cx - r.width / 2), round(cy - r.height / 2)))


# 1. the layout (percent of the box, as in the card's CSS)
pad = 200  # room so rotating and warping never cuts anything off
c = Image.new("RGBA", (W + pad * 2, H + pad * 2), (0, 0, 0, 0))
back = load("pizzas/angled/hawaiian.webp", 0.74 * W)
front = load("pizzas/angled/pepperoni.webp", 0.78 * W)
wings = load("wings/plate-8.webp", 0.58 * W)
put(c, back, pad + W - back.width, pad + 0, 6)
put(c, front, pad + 0, pad + 0.20 * H, -5)
put(c, wings, pad + 0.18 * W, pad + 0.57 * H, 4)

# 2. beam vertical
c = c.rotate(TILT, resample=Image.BICUBIC, center=(c.width / 2, pad))
a = np.asarray(c).astype(np.float32)
h, w = a.shape[:2]
ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)

# 3. warp (for every output pixel, where it comes from in the source)
# the squeeze runs from the top of the food to the bottom of the wings:
# full squeeze at the top, none at the bottom (the wings stay normal size)
rows = np.where(a[..., 3].max(axis=1) > 8)[0]
top, bottom = float(rows[0]), float(rows[-1])
span = bottom - top
t_out = (ys - top) / span
t_src = np.clip(t_out, 0, 1) ** (1 / SQUASH)   # squash toward the top
src_y = np.where(ys > bottom, ys, top + t_src * span)
s = TOP_WIDTH + (1 - TOP_WIDTH) * np.clip(t_out, 0, 1)
cx = w / 2
src_x = cx + (xs - cx) / s
out = np.stack([ndimage.map_coordinates(a[..., k], [src_y, src_x], order=1, mode="constant") for k in range(4)], axis=-1)
out[ys < top] = 0  # nothing above the food (no smeared rows)
img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")

# 4. back to the beam's angle, trim, save
img = img.rotate(-TILT, resample=Image.BICUBIC, center=(w / 2, pad))
TOP_MARGIN = 4 * U  # the back pizza's tilted edge pokes above the box; the card places the picture 4cqw higher
img = img.crop((pad, pad - TOP_MARGIN, pad + W, pad + H))
img.save(f"{PUB}/promos/space-food.webp", "WEBP", quality=88, method=6)
print("saved promos/space-food.webp", img.size)
