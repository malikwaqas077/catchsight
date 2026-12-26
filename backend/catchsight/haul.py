"""A haul on a moving belt: what the camera sees at each moment, and what really passed."""
import functools
import json

import cv2
import numpy as np

from . import core, sea, vision

FIXED = ("drops", "salt", "glare")                      # sit on the lens or hang from the ceiling, so they stay in place
WINDOW = 1028                                           # strip pixels that the camera sees along the belt
SCALE = core.H / WINDOW
STEP = 120                                              # strip pixels between two pictures, about 10 cm of belt
REFERENCE = 0.5117                                       # detail of the clean, empty belt, set from the validation photos by train/calibrate.py
LIGHT, BLIND = 98, 0.25                                 # a picture is good if it is lighter than this and less of the belt is blurred than this


@functools.lru_cache(maxsize=1)
def hauls():
    return {h["key"]: h for h in json.loads((vision.MODELS / "hauls.json").read_text())}


@functools.lru_cache(maxsize=3)
def strip(key):
    return belt(cv2.imread(str(vision.MODELS / f"haul-{key}.jpg")))


def belt(im):
    """Empty belt, the haul, empty belt. The empty part repeats one stretch of the haul where no fish lies."""
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)[:, 40:-40].astype(np.int16)
    odd = np.abs(cv2.blur(g.astype(np.float32), (25, 25)) - np.median(cv2.blur(g[::7].astype(np.float32), (25, 3)), 0)).max(1)
    y = int(np.argmin([odd[k:k + 80].max() for k in range(0, len(im) - 80, 4)])) * 4
    n = min(range(24, 60), key=lambda k: np.abs(g[y:y + 20] - g[y + k:y + k + 20]).mean())        # the slats repeat, so one stretch can be tiled
    empty = np.tile(im[y:y + n], (WINDOW // n + 1, 1, 1))[-WINDOW:]
    return np.concatenate([empty, im, empty])


def length(key):
    """Belt travel, in strip pixels, for the whole haul to pass."""
    return hauls()[key]["height"] + WINDOW


def see(long, travel, size=vision.VIEW, **strength):
    """The camera picture when the belt has moved `travel` strip pixels. Fish come in at the top and leave at the bottom."""
    y = int(np.clip(len(long) - WINDOW - travel, 0, len(long) - WINDOW))
    im = cv2.resize(long[y:y + WINDOW], size, interpolation=cv2.INTER_AREA)
    if strength:
        im = sea.apply(im, seed=1, **{k: v for k, v in strength.items() if k in FIXED})
        im = sea.apply(im, seed=int(travel) + 2, **{k: v for k, v in strength.items() if k not in FIXED})
    return im


def frame(key, travel, size=vision.VIEW, **strength):
    return see(strip(key), travel, size, **strength)


def good(h):
    return h.light > LIGHT and h.blind < BLIND


def run(session, long, step=STEP, **strength):
    """The whole chain on one haul. Gives the catches and the share of good pictures. long: from `strip` or `belt`."""
    counter, out, ok = core.Counter(), [], []
    for travel in range(step, len(long) - WINDOW + step, step):
        fish, label, rgb = vision.look(session, see(long, travel, **strength))
        ok.append(good(core.check(rgb, label, REFERENCE)))
        out += counter.step(fish, step * SCALE, ok[-1])
    return out + counter.end(), float(np.mean(ok))
