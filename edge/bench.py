"""Runs the camera program on the three hauls, compares it with the answers of my PC, and writes the timings.
python bench.py build/catchsight speed.json            on the ARM computer
python bench.py build/catchsight --expect              on the PC: writes expected.json"""
import json
import os
import pathlib
import platform
import re
import subprocess
import sys

import numpy as np

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "backend"))
from catchsight import haul, vision  # noqa: E402


def frames(key):
    f = HERE / f"build/{key}.rgb"
    if not f.exists():
        f.write_bytes(b"".join(vision.shrink(haul.frame(key, t)).tobytes() for t in range(haul.STEP, haul.length(key) + haul.STEP, haul.STEP)))
    return f


def run(program, model, key, threads):
    out = HERE / f"build/{key}.wire"
    r = subprocess.run([program, str(vision.MODELS / f"fish-{model}.onnx"), str(frames(key)), str(haul.STEP * haul.SCALE), str(threads), str(out), "1", str(haul.REFERENCE)],
                       capture_output=True, text=True, check=True)
    d = json.loads(r.stdout)
    out.with_suffix(".fish.json").write_text(json.dumps(d["fish"]))
    return d


def board():
    try:
        name = re.search(r"Model name:\s*(.+)", subprocess.run(["lscpu"], capture_output=True, text=True, check=True).stdout).group(1)
    except (OSError, AttributeError, subprocess.CalledProcessError):
        name = platform.processor()
    return name.strip()


def main(program, target):
    program = str(pathlib.Path(program).resolve())
    answers = {f"{m} {k}": run(program, m, k, 1)["fish"] for m in ("int8", "fp32") for k in haul.hauls()}
    if target == "--expect":
        (HERE / "expected.json").write_text(json.dumps(answers))
        print({k: len(v) for k, v in answers.items()})
        return
    expected = json.loads((HERE / "expected.json").read_text())
    count, kinds, mm = [], 0, []
    for k, got in answers.items():
        want = expected[k]
        count.append(abs(len(got) - len(want)))
        if len(got) == len(want):
            kinds += sum(a[0] != b[0] for a, b in zip(got, want))
            mm += [abs(a[1] - b[1]) for a, b in zip(got, want)]
    print("count differs by", count, "kinds that differ", kinds, "largest length difference mm", max(mm, default=None), "average", float(np.mean(mm)) if mm else None)
    assert max(count) <= 1 and kinds <= 4 and np.mean(mm) < 1.5
    same = "It counted the same fish as my PC" if max(count) == 0 else f"Its count differed from my PC by at most {max(count)} fish in a haul"
    rows, rest = [], []
    for m, name in (("int8", "8-bit"), ("fp32", "32-bit")):
        for n in (1, 2, 4):
            if n <= os.cpu_count():
                r = run(program, m, "piled", n)
                rows.append(dict(model=name, threads=n, ms=r["network_ms"], p95=r["network_p95_ms"]))
                rest.append(r["rest_ms"])
                print(rows[-1], flush=True)
    pathlib.Path(target).write_text(json.dumps(dict(board=f"{board()}, a GitHub ARM64 computer", cores=os.cpu_count(), rows=rows, rest_ms=float(np.median(rest)),
                                                    same_as_pc=f"{same}, with lengths within {max(mm)} mm.")))


if __name__ == "__main__":
    main(*sys.argv[1:3])
