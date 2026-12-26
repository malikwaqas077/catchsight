"""Run the network with ONNX Runtime and turn its output into fish."""
import pathlib

import cv2
import numpy as np

from . import core

MODELS = pathlib.Path(__file__).parent / "data"
VIEW = (616, 514)                                       # the picture as it is shown and sent, before the network's 384 x 320


def session(name="fish-int8.onnx", threads=2):
    import onnxruntime as ort
    o = ort.SessionOptions()
    o.intra_op_num_threads = threads
    o.inter_op_num_threads = 1
    path = pathlib.Path(name) if "/" in str(name) else MODELS / name
    return ort.InferenceSession(str(path), o, providers=["CPUExecutionProvider"])


def shrink(im):
    """BGR picture of any size to the network's RGB input."""
    if im.shape[:2] != VIEW[::-1]:
        im = cv2.resize(im, VIEW, interpolation=cv2.INTER_AREA)
    return cv2.resize(im, (core.W, core.H), interpolation=cv2.INTER_LINEAR)[..., ::-1]


def look(run, im):
    """Gives (fish, label map, network input) for a BGR picture. run: a session from `session`."""
    rgb = np.ascontiguousarray(shrink(im))
    out = run.run(None, {run.get_inputs()[0].name: rgb[None]})
    fish, label = core.decode(*(o[0] for o in out))
    return fish, label, rgb
