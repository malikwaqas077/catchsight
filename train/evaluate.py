"""How good is it? Matches fish by overlap with the hand-drawn outlines, at the network's 96 x 80 cells.
python evaluate.py model.onnx [test|val] [--sea]"""
import json
import pathlib
import sys

import cv2
import numpy as np

from data import TEST, VAL, load, read, touching
from net import STRIDE

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "backend"))
from catchsight import core, haul, sea, vision  # noqa: E402, F401

BLOCK = 0.5                                                                     # overlap (IoU) needed to be the same fish


def truth(image):
    idx, m = np.zeros((core.GH, core.GW), np.int32), np.array([core.W / 1232, core.H / 1028], np.float32)
    for n, f in enumerate(image["fish"]):
        parts = [np.round((p * m / STRIDE - 0.5 + 0.5 / STRIDE) * 16).astype(np.int32) for p in f["parts"]]
        cv2.fillPoly(idx, parts, n + 1, shift=4)
    return idx


def match(label, n, idx, m):
    """Pairs (found, true) with overlap of at least one half. Such pairs cannot clash."""
    joint = np.zeros((n + 1, m + 1), int)
    np.add.at(joint, (label.ravel(), idx.ravel()), 1)
    a, b, inter = joint.sum(1)[1:, None], joint.sum(0)[None, 1:], joint[1:, 1:]
    return np.argwhere(inter / np.maximum(a + b - inter, 1) >= BLOCK)


def score(run, items, pics, px_per_cm=core.PX_PER_CM, effect=None, k=0.0):
    rows, counts = [], []
    for i, (image, im) in enumerate(zip(items, pics)):
        if effect:
            im = sea.apply(im, seed=image["id"], **{effect: k})
        fish, label, _ = vision.look(run, im)
        pairs = match(label, len(fish), truth(image), len(image["fish"]))
        counts.append((touching(image), len(image["fish"]), len(fish), len(pairs)))
        for a, b in pairs:
            f, t = fish[a], image["fish"][b]
            rows.append((touching(image), t["kind"], f.kind, t["cm"], f.length / px_per_cm, f.share, f.score, f.edge))
    return np.array(rows, float), np.array(counts, int)


def summary(rows, counts):
    out = {}
    for name, a, b in (("separated", rows[:, 0] == 0, counts[:, 0] == 0), ("touching", rows[:, 0] == 1, counts[:, 0] == 1), ("all", rows[:, 0] >= 0, counts[:, 0] >= 0)):
        r, c = rows[a], counts[b]
        if not len(r):
            continue
        out[name] = dict(fish=int(c[:, 1].sum()), found=round(100 * c[:, 3].sum() / c[:, 1].sum(), 1), extra=round(100 * (c[:, 2] - c[:, 3]).sum() / c[:, 1].sum(), 1),
                         kind=round(100 * float((r[:, 1] == r[:, 2]).mean()), 1), length_cm=round(float(np.abs(r[:, 4] - r[:, 3]).mean()), 2),
                         bias_cm=round(float((r[:, 4] - r[:, 3]).mean()), 2))
    return out


def pictures(items):
    return [cv2.resize(read(i), vision.VIEW, interpolation=cv2.INTER_AREA) for i in items]


if __name__ == "__main__":
    run, items = vision.session(sys.argv[1], 4), load(VAL if "val" in sys.argv else TEST)
    pics = pictures(items)
    if "--sea" not in sys.argv:
        rows, counts = score(run, items, pics)
        print(json.dumps(summary(rows, counts), indent=1))
        table = np.zeros((6, 6), int)
        np.add.at(table, (rows[:, 1].astype(int), rows[:, 2].astype(int)), 1)
        print("true kind down, answer across", core.NAMES), print(table)
    else:
        out = {}
        for e in sea.EFFECTS:
            for k in (0.25, 0.5, 0.75, 1.0):
                s = summary(*score(run, items[::3], pics[::3], effect=e, k=k))["all"]
                out[f"{e} {k}"] = s
                print(e, k, s, flush=True)
        pathlib.Path(sys.argv[1]).with_suffix(".sea.json").write_text(json.dumps(out))
