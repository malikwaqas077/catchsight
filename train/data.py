"""Pictures and targets. Splits are by group of fish, so no fish is in two of them. TEST is the split of the AutoFish paper."""
import json
import os
import pathlib
import sys

import cv2
import numpy as np
import torch

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "backend"))
from catchsight import sea  # noqa: E402
from net import LENGTH, OFFSET, STRIDE, H, W  # noqa: E402

ROOT = pathlib.Path(__file__).parents[1] / "data" / "autofish"
TEST, VAL = (10, 14, 20, 21, 22), (1, 6, 11, 17, 25)
TRAIN = tuple(g for g in range(1, 26) if g not in TEST + VAL)
PX_PER_CM = 12.40 * W / 1232                                                    # input pixels for a centimetre on the belt, from the training fish
KIND = {0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 5}                               # saithe joins "other"


def load(groups):
    a = json.loads((ROOT / "annotations.json").read_text())
    images = {i["id"]: dict(i, fish=[]) for i in a["images"] if i["group"] in groups}
    for x in a["annotations"]:
        if x["image_id"] in images:
            images[x["image_id"]]["fish"].append(dict(kind=KIND[x["category_id"]], cm=x["length"], fish=x["fish_id"],
                                                      parts=[np.array(s, np.float32).reshape(-1, 2) / 2 for s in x["segmentation"]]))
    return list(images.values())


def touching(image):
    return (int(image["file_name"][-9:-4]) - 1) % 60 >= 40


def read(image):
    return cv2.imread(str((ROOT / image["file_name"]).with_suffix(".jpg")))


def targets(fish, M=None, scale=1.0):
    """Maps at a quarter of the input size. M moves half-size picture points to input points."""
    h, w = H // STRIDE, W // STRIDE
    M = np.array([[W / 1232, 0, 0], [0, H / 1028, 0]], np.float32) if M is None else M
    kind, idx = np.zeros((h, w), np.int64), np.zeros((h, w), np.int32)
    size = []
    for n, f in enumerate(fish):
        parts = [(p @ M[:, :2].T + M[:, 2]) / STRIDE - 0.5 + 0.5 / STRIDE for p in f["parts"]]
        cv2.fillPoly(idx, [np.round(p * 16).astype(np.int32) for p in parts], n + 1, shift=4)
        size.append(f["cm"] * PX_PER_CM * scale)
    middle, off, length = np.zeros((h, w), np.float32), np.zeros((2, h, w), np.float32), np.zeros((h, w), np.float32)
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    for n, f in enumerate(fish):
        m = idx == n + 1
        if m.sum() < 6:
            kind[m] = 255
            continue
        cy, cx = ys[m].mean(), xs[m].mean()
        middle = np.maximum(middle, np.exp(-((xs - cx) ** 2 + (ys - cy) ** 2) / (2 * 2.0 ** 2)))
        off[0][m], off[1][m] = (cx - xs[m]) * STRIDE / OFFSET, (cy - ys[m]) * STRIDE / OFFSET
        length[m], kind[m] = size[n] / LENGTH, f["kind"] + 1
    return kind, middle, off, length


def shared(items, groups, small):
    """All pictures in one file on disk, so that the workers share the memory."""
    f = ROOT.parent / f"pics_{small}_{'_'.join(map(str, groups))}.npy"
    if not f.exists():
        part = f.with_suffix(f".{os.getpid()}.npy")
        a = np.lib.format.open_memmap(part, "w+", np.uint8, (len(items), 1028 // small, 1232 // small, 3))
        for n, i in enumerate(items):
            a[n] = cv2.resize(read(i), (1232 // small, 1028 // small), interpolation=cv2.INTER_AREA)
        a.flush()
        part.rename(f)
    return np.load(f, mmap_mode="r")


class Belt(torch.utils.data.Dataset):
    def __init__(self, groups, rough=0.0, small=2):
        self.items, self.rough, self.small = load(groups), rough, small
        self.pics = shared(self.items, groups, small)
        self.epoch = 0

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        r = np.random.default_rng([self.epoch, i, 7])
        s, t = r.uniform(0.85, 1.2), np.radians(r.uniform(-20, 20))
        fx, fy = r.choice([-1, 1], 2)
        A = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]]) @ np.diag([fx, fy]) * s * (W / 1232)
        b = np.array([W / 2, H / 2]) + r.uniform(-0.08, 0.08, 2) * [W, H] - A @ np.array([616, 514])
        M = np.c_[A, b].astype(np.float32)
        P = M.copy()
        P[:, :2] *= self.small
        im = cv2.warpAffine(np.asarray(self.pics[i]), P, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        # fish mirrored in at the border have no label, so blank them out
        inside = cv2.warpAffine(np.ones(self.pics[i].shape[:2], np.uint8), P, (W, H), flags=cv2.INTER_NEAREST)
        im[inside == 0] = (190, 195, 195)
        x = im.astype(np.float32) * r.uniform(0.65, 1.3)
        x = (x - x.mean()) * r.uniform(0.75, 1.25) + x.mean()
        grey = x.mean(2, keepdims=True)
        x = np.clip((x - grey) * r.uniform(0.6, 1.3) + grey, 0, 255) * r.uniform(0.94, 1.06, 3)
        im = np.clip(x, 0, 255).astype(np.uint8)
        if r.random() < self.rough:
            for name in r.permutation(sea.TRAINED)[:r.integers(1, 3)]:
                im = sea.EFFECTS[name](im, r.uniform(0.1, 1.0), r)
        kind, middle, off, length = targets(self.items[i]["fish"], M, s)
        return im[..., ::-1].copy(), kind, middle[None], off, length[None]
