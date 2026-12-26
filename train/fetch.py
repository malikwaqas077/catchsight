"""Download AutoFish (CC BY 4.0) and keep half-size JPEGs. The originals are 11 GB."""
import concurrent.futures as cf
import json
import pathlib
import time
import urllib.request

import cv2
import numpy as np

BASE = "https://huggingface.co/datasets/vapaau/autofish/resolve/main/"
OUT = pathlib.Path(__file__).parents[1] / "data" / "autofish"


def get(path):
    for wait in (1, 5, 20, 60, 0):
        try:
            return urllib.request.urlopen(BASE + path, timeout=60).read()
        except Exception as e:
            err = e
            time.sleep(wait)
    raise err


def one(name, flags=cv2.IMREAD_COLOR):
    to = (OUT / name).with_suffix(".jpg")
    if to.exists():
        return
    im = cv2.imdecode(np.frombuffer(get(name), np.uint8), flags)
    im = cv2.resize(im, (im.shape[1] // 2, im.shape[0] // 2), interpolation=cv2.INTER_AREA)
    to.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(to), im, [cv2.IMWRITE_JPEG_QUALITY, 93])


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "annotations.json").write_bytes(get("annotations.json"))
    names = [i["file_name"] for i in json.loads((OUT / "annotations.json").read_text())["images"]]
    names += [f"camera_calibration/group_{g}/{i:05d}.png" for g in (1, 10, 14, 25) for i in range(1, 21)]
    with cf.ThreadPoolExecutor(8) as ex:
        for k, _ in enumerate(ex.map(one, names)):
            if k % 100 == 0:
                print(k, flush=True)
    print("done", len(names))
