"""Every number the app shows, measured in one go on the test groups. Writes backend/catchsight/data/results.json.
python report.py            needs fish-fp32.onnx, fish-int8.onnx and build/clean-int8.onnx (see README)"""
import json
import subprocess
import sys

import numpy as np

from data import TEST, load
from evaluate import core, haul, pictures, score, sea, summary, vision
from make_hauls import HAULS, pick, strip

HERE = vision.pathlib.Path(__file__).parent
OUT = vision.MODELS / "results.json"


def weather(run, items, pics):
    rows = []
    for e, k in [("clean", 0)] + [(e, k) for e in sea.EFFECTS for k in (0.25, 0.5, 0.75, 1)]:
        effect = None if k == 0 else e
        s = summary(*score(run, items, pics, effect=effect, k=k))["all"]
        ok = []
        for i, im in zip(items, pics):
            _, label, rgb = vision.look(run, sea.apply(im, seed=i["id"], **{e: k}) if effect else im)
            ok.append(haul.good(core.check(rgb, label, haul.REFERENCE)))
        rows.append(dict(effect=e, strength=k, found=s["found"], kind=s["kind"], length_cm=s["length_cm"], good=round(100 * float(np.mean(ok)))))
        print(rows[-1], flush=True)
    return rows


def counting(run):
    """Twenty different belts for each of the three kinds of haul. The three in the app are among them."""
    out = []
    for key, _, _, parts, _ in HAULS:
        n = fish = counted = low = said = asked = moved = 0
        worst = 0.0
        for k in range(20):
            im, truth = strip(pick(parts, k))
            got, _ = haul.run(run, haul.belt(im))
            a, b = np.bincount([f["kind"] for f in truth], minlength=6), np.bincount([c.kind for c in got], minlength=6)
            n, fish, counted, asked = n + 1, fish + len(truth), counted + len(got), asked + sum(c.reason > 0 for c in got)
            worst = max(worst, abs(len(got) - len(truth)) / len(truth))
            moved += np.abs(a - b).sum()
            low += sum(f["cm"] * 10 < core.MINIMUM[f["kind"]] for f in truth)
            said += sum(c.mm < core.MINIMUM[c.kind] for c in got)
        out.append(dict(key=key, hauls=n, fish=fish, counted=counted, worst=round(100 * worst, 1), below_true=low, below_said=said, asked=round(100 * asked / counted, 1),
                        kind_error=round(100 * float(moved) / fish, 1)))
        print(out[-1], flush=True)
    return out


def main():
    items = load(TEST)
    pics, third = pictures(items), slice(None, None, 3)
    models = {n: vision.session(p, 4) for n, p in dict(fp32="fish-fp32.onnx", int8="fish-int8.onnx", clean=str(HERE / "build/clean-int8.onnx")).items()}
    test, table = {}, np.zeros((6, 6), int)
    for n, run in models.items():
        rows, counts = score(run, items, pics)
        test[n] = summary(rows, counts)
        print(n, test[n], flush=True)
        if n == "int8":
            np.add.at(table, (rows[:, 1].astype(int), rows[:, 2].astype(int)), 1)
    r = dict(test=test, kb={n: round((vision.MODELS / f"fish-{n}.onnx").stat().st_size / 1024) for n in ("fp32", "int8")}, confusion=table.tolist(),
             sea={n: weather(models[m], items[third], pics[third]) for n, m in (("sea", "int8"), ("clean", "clean"))}, hauls=counting(models["int8"]))
    speed = HERE / "speed.json"                                                 # from the ARM job in .github/workflows/ci.yml
    r["speed"] = json.loads(speed.read_text()) if speed.exists() else None
    r["gateway"] = json.loads(subprocess.run([sys.executable, str(HERE.parent / "firmware/size.py")], capture_output=True, text=True, check=True).stdout)
    OUT.write_text(json.dumps(r))


if __name__ == "__main__":
    main()
