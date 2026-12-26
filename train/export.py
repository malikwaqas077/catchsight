"""Trained weights to ONNX, then to 8-bit whole numbers. python export.py sea ../backend/catchsight/data/fish"""
import pathlib
import sys

import numpy as np
import onnx
import torch
from net import H, Net, W
from onnxruntime.quantization import CalibrationDataReader, CalibrationMethod, QuantFormat, QuantType, quantize_static
from onnxruntime.quantization.shape_inference import quant_pre_process

from data import TRAIN, Belt

HERE = pathlib.Path(__file__).parent


class Reader(CalibrationDataReader):
    def __init__(self, n=96, rough=0.5):
        data = Belt(TRAIN, rough)
        self.it = iter([dict(rgb=data[i][0][None]) for i in np.random.default_rng(0).choice(len(data), n, replace=False)])

    def get_next(self):
        return next(self.it, None)


def main(name, out):
    torch.backends.mkldnn.enabled = False
    net = Net()
    s = torch.load(HERE / f"{name}.pt", weights_only=True)
    net.load_state_dict({k.removeprefix("module."): v for k, v in s["ema"].items() if k != "n_averaged"})
    net.eval()
    full, plain, small = f"{out}-fp32.onnx", str(HERE / "build/plain.onnx"), f"{out}-int8.onnx"
    pathlib.Path(plain).parent.mkdir(exist_ok=True)
    torch.onnx.export(net, torch.zeros(1, H, W, 3, dtype=torch.uint8), full, input_names=["rgb"], output_names=["kind", "middle", "offset", "length"],
                      opset_version=17, dynamo=False)
    quant_pre_process(full, plain)
    g = onnx.load(plain).graph
    # The last layers stay in floating point: they are tiny, and lengths need finer steps than 8 bits give.
    ends = {o.name for o in g.output}
    keep = [n.name for n in g.node if set(n.output) & ends]
    first = next(n.name for n in g.node if n.op_type == "Conv")
    keep += [n.name for n in g.node[:[n.name for n in g.node].index(first)]]
    quantize_static(plain, small, Reader(), quant_format=QuantFormat.QDQ, per_channel=True, activation_type=QuantType.QInt8, weight_type=QuantType.QInt8,
                    calibrate_method=CalibrationMethod.MinMax, nodes_to_exclude=keep)
    for f in (full, small):
        print(f, pathlib.Path(f).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(*sys.argv[1:3])
