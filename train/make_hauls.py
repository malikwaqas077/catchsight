"""Join test photos into long belts, so that each fish passes the camera once. Only fish the network has never seen.
Writes backend/catchsight/data/haul-*.jpg and hauls.json"""
import json

import cv2
import numpy as np
from evaluate import core, vision

from data import TEST, load, read

HAULS = [("spread", "Spread out", "Fish lie apart, as after a sorting table", (0, 20), 3), ("piled", "Piled up", "Fish touch and cover each other", (40,), 7),
         ("mixed", "Mixed", "Some apart, some in piles", (0, 40), 12)]
SEAM = 24                                                                       # half-size pixels over which two photos blend


def strip(images):
    """Top photo passes last. Gives the long picture and the fish with their place in it."""
    pics, fish, y = [read(i).astype(np.float32) for i in images], [], 0
    level = np.mean([p.mean((0, 1)) for p in pics], 0)
    for n, p in enumerate(pics):
        p *= level / p.mean((0, 1))
        if n:                                                                   # fade into the photo above
            a = np.linspace(0, 1, SEAM)[:, None, None]
            p[:SEAM] = p[:SEAM] * a + pics[n - 1][-SEAM:] * (1 - a)
    for n, (i, p) in enumerate(zip(images, pics)):
        for f in i["fish"]:
            pts = np.concatenate(f["parts"])
            fish.append(dict(id=f["fish"], kind=f["kind"], cm=f["cm"], x=round(float(pts[:, 0].mean()), 1), y=round(float(pts[:, 1].mean()) + y, 1)))
        y += len(p) - (SEAM if n < len(pics) - 1 else 0)
    joined = np.concatenate([p if n == len(pics) - 1 else p[:-SEAM] for n, p in enumerate(pics)])
    return np.clip(joined, 0, 255).astype(np.uint8), fish


def pick(parts, k):
    """One photo of each half of each test group (or the photo of all its fish), so no fish comes twice."""
    images, out = {i["file_name"]: i for i in load(TEST)}, []
    for n, g in enumerate(TEST):
        sets = parts if len(parts) == 1 else (0, 20) if parts == (0, 20) or n % 2 == 0 else (40,)
        out += [images[f"group_{g:02d}/{s + k % 20 + 1:05d}.png"] if f"group_{g:02d}/{s + k % 20 + 1:05d}.png" in images else by_number(images, g, s + k % 20) for s in sets]
    return out


def by_number(images, g, at):
    return sorted((i for i in images.values() if i["group"] == g), key=lambda i: i["file_name"])[at]


if __name__ == "__main__":
    info = []
    for key, name, about, parts, k in HAULS:
        im, fish = strip(pick(parts, k))
        assert len({f["id"] for f in fish}) == len(fish)
        cv2.imwrite(str(vision.MODELS / f"haul-{key}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 82])
        info.append(dict(key=key, name=name, about=about, height=im.shape[0], fish=fish))
        print(key, im.shape, len(fish), "fish", [sum(f["kind"] == k for f in fish) for k in range(6)],
              "below minimum", sum(f["cm"] * 10 < core.MINIMUM[f["kind"]] for f in fish))
    (vision.MODELS / "hauls.json").write_text(json.dumps(info))
