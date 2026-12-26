"""What a camera on a fishing boat does to a picture. Each effect takes a uint8 BGR picture and a strength from 0 to 1."""
import cv2
import numpy as np


def _blobs(rng, h, w, n, small, large):
    """A soft mask of n round drops."""
    m = np.zeros((h, w), np.float32)
    for _ in range(n):
        r = rng.uniform(small, large) * w
        axes = (max(1, int(r)), max(1, int(r * rng.uniform(0.7, 1.0))))
        cv2.ellipse(m, (int(rng.uniform(0, w)), int(rng.uniform(0, h))), axes, rng.uniform(0, 180), 0, 360, 1.0, -1)
    return cv2.GaussianBlur(m, (0, 0), 0.004 * w + 0.6)[..., None]


def drops(im, k, rng):
    """Water drops on the lens: the scene behind each is shifted and out of focus."""
    h, w = im.shape[:2]
    m = _blobs(rng, h, w, int(round(28 * k)), 0.012, 0.05)
    behind = cv2.GaussianBlur(np.roll(im, (int(0.04 * h), int(-0.03 * w)), (0, 1)), (0, 0), 0.012 * w)
    return (im * (1 - m) + np.minimum(behind * 1.08, 255) * m).astype(np.uint8)


def salt(im, k, rng):
    """Dried salt: a patchy grey veil that takes away contrast."""
    h, w = im.shape[:2]
    veil = cv2.resize(rng.random((6, 7)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    grain = cv2.resize(rng.random((h // 4, w // 4)).astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
    a = np.clip(k * (0.25 + 0.75 * veil) * (0.8 + 0.4 * grain), 0, 0.92)[..., None] * 0.85
    return (cv2.GaussianBlur(im, (0, 0), 0.3 + 0.004 * w * k) * (1 - a) + 190 * a).astype(np.uint8)


def shake(im, k, rng):
    """Movement during the exposure, from the belt, the roll and the engine."""
    n = int(round(0.05 * im.shape[1] * k))
    if n < 2:
        return im
    t = rng.uniform(0, np.pi)
    kernel = np.zeros((n, n), np.float32)
    c, d = (n - 1) / 2, (n - 1) / 2 * np.array([np.cos(t), np.sin(t)])
    cv2.line(kernel, tuple(int(round(v)) for v in c - d), tuple(int(round(v)) for v in c + d), 1.0, 1)
    return cv2.filter2D(im, -1, kernel / kernel.sum(), borderType=cv2.BORDER_REFLECT)


def dark(im, k, rng):
    """Little light: fewer photons, so the picture is dim and noisy."""
    photons = 255 * (1 - k) ** 2 + 4
    x = rng.poisson(im.astype(np.float32) / 255 * photons).astype(np.float32) + rng.normal(0, 1.2, im.shape)
    return np.clip(x / photons * 255 * (1 - 0.45 * k), 0, 255).astype(np.uint8)


def glare(im, k, rng):
    """A lamp reflected in wet metal and fish. Never used in training."""
    h, w = im.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    s = np.zeros((h, w), np.float32)
    for _ in range(3):
        cx, cy, t = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, np.pi)
        u, v = (x - cx) * np.cos(t) + (y - cy) * np.sin(t), -(x - cx) * np.sin(t) + (y - cy) * np.cos(t)
        s += np.exp(-(u / (0.32 * w)) ** 2 - (v / (0.10 * w)) ** 2)
    return np.clip(im + (330 * k * s)[..., None], 0, 255).astype(np.uint8)


EFFECTS = dict(drops=drops, salt=salt, shake=shake, dark=dark, glare=glare)
TRAINED = ("drops", "salt", "shake", "dark")


def apply(im, seed=0, **strength):
    for name, f in EFFECTS.items():
        k = float(np.clip(strength.get(name, 0), 0, 1))
        if k > 0:
            im = f(im, k, np.random.default_rng([seed, len(name), ord(name[0])]))
    return im
