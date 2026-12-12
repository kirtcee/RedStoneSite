# Run from the project folder:  python3 scripts/angled-pizzas.py
# (needs Pillow, numpy, scipy). Add names after the command to redo only those. Makes public/images/pizzas/angled/<name>.webp
# from the photos in source-photos/pizzas-angled/ (pizzas on a black
# background): cuts the pizza out, trims it, and saves it at the same width
# as before (760px) so every card and cover keeps its size.
# After running this, rebuild the pictures made from these photos:
#   combo-images.py, deal-pizza-images.py, space-food.py, byo-image.py, share-images.py
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

SRC = "source-photos/pizzas-angled"
OUT = "public/images/pizzas/angled"
WIDTH, HEIGHT = 760, 481  # every angled pizza is exactly this size, like the old set, so layouts don't shift
NAMES = [
    "bourbon", "canadian", "deluxe", "hawaiian", "meat-lover", "pepperoni", "veggie-lover",
    "butter-chicken", "greek", "loaded-veggie", "mexican", "shahi-paneer", "shawarma",
]

import sys

# python3 scripts/angled-pizzas.py greek mexican  -> only those (the rest stay as they are)
for n in sys.argv[1:] or NAMES:
    im = Image.open(f"{SRC}/{n}.png").convert("RGB")
    a = np.asarray(im).astype(int)
    # background: very dark pixels connected to the edges
    dark = a.max(axis=2) < 28
    lab, _ = ndimage.label(dark)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    fg = ndimage.binary_fill_holes(~bg)
    # keep only the pizza (largest piece), smooth the edge
    lab2, k = ndimage.label(fg)
    if k > 1:
        sizes = ndimage.sum(fg, lab2, range(1, k + 1))
        fg = lab2 == (np.argmax(sizes) + 1)
    fg = ndimage.binary_erosion(fg, iterations=2)
    alpha = Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    out = im.convert("RGBA")
    out.putalpha(alpha)
    out = out.crop(alpha.point(lambda v: 255 if v > 20 else 0).getbbox())
    out = out.resize((WIDTH, HEIGHT), Image.LANCZOS)  # small height change evens out each photo's tilt
    out.save(f"{OUT}/{n}.webp", "WEBP", quality=88, method=6)
    print(n, out.size)
