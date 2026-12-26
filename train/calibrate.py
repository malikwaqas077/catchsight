"""Settings that are chosen on the validation groups, never on the test groups. python calibrate.py ../backend/catchsight/data/fish-int8.onnx"""
import os
import pathlib
import subprocess
import sys

import numpy as np

HERE = pathlib.Path(__file__).parent


def one(model):
    from evaluate import VAL, load, pictures, score, summary, vision
    items = load(VAL)
    print(summary(*score(vision.session(model, 4), items, pictures(items)))["all"])


def main(model):
    print("How sure must the network be that a point is the middle of a fish?")
    for p in (0.15, 0.2, 0.3, 0.4, 0.5):
        so = HERE / f"build/core-{p}.so"
        subprocess.run(["cc", "-std=c99", "-O2", "-shared", "-fPIC", f"-DPEAK={np.log(p / (1 - p)):.4f}f", str(HERE.parent / "core/catch.c"), "-o", str(so)], check=True)
        print(p, subprocess.run([sys.executable, __file__, model, "one"], env=os.environ | {"CATCHSIGHT_CORE": str(so)}, capture_output=True, text=True, check=True).stdout.strip(), flush=True)

    from evaluate import VAL, core, load, pictures, score, sea, summary, vision
    run, items = vision.session(model, 4), load(VAL)[::3]
    pics = pictures(items)

    def health(reference, effect=None, k=0.0):
        out = []
        for i, im in zip(items, pics):
            _, label, rgb = vision.look(run, sea.apply(im, seed=i["id"], **{effect: k}) if effect else im)
            out.append(core.check(rgb, label, reference))
        return out
    plain = [h.detail for h in health(1.0) if h.tiles]
    ref = float(np.mean(plain))
    print(f"\nhaul.REFERENCE = {ref:.4f}   (spread over photos {np.std(plain) / ref:.1%})\n")
    print("effect strength | light p10 p50 | blind p50 p90 | fish found, kind right, cm")
    for e, k in [(None, 0)] + [(e, k) for e in sea.EFFECTS for k in (0.25, 0.5, 0.75, 1.0)]:
        h = health(ref, e, k)
        light, blind = [x.light for x in h], [x.blind for x in h]
        s = summary(*score(run, items, pics, effect=e, k=k))["all"]
        print(f"{e} {k} | {np.percentile(light, 10):.0f} {np.median(light):.0f} | {np.median(blind):.2f} {np.percentile(blind, 90):.2f} | {s['found']} {s['kind']} {s['length_cm']}", flush=True)


if __name__ == "__main__":
    one(sys.argv[1]) if sys.argv[2:] == ["one"] else main(sys.argv[1])
