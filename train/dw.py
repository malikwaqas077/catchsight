"""Swap a network's depthwise convolutions for the C version in dw.c, for training only. The weights stay the same."""
import ctypes
import pathlib
import subprocess

import torch
import torch.nn as nn

HERE = pathlib.Path(__file__).parent


def library():
    so = HERE / "build" / "dw.so"
    if not so.exists() or so.stat().st_mtime < (HERE / "dw.c").stat().st_mtime:
        so.parent.mkdir(exist_ok=True)
        subprocess.run(["cc", "-O3", "-march=native", "-ffast-math", "-shared", "-fPIC", str(HERE / "dw.c"), "-o", str(so)], check=True)
    return ctypes.CDLL(str(so))


LIB = None


def ptr(t):
    return ctypes.c_void_p(t.data_ptr())


class Depthwise(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, w, stride):
        x, w = x.contiguous(), w.contiguous()
        n, c, h, v = x.shape
        size = (n, c, (h - 1) // stride + 1, (v - 1) // stride + 1)
        o = torch.empty(size)
        LIB.dw_forward(ptr(x), ptr(w), ptr(o), *(ctypes.c_int(i) for i in (n, c, h, v, size[2], size[3], w.shape[2], stride)))
        ctx.save_for_backward(x, w)
        ctx.stride = stride
        return o

    @staticmethod
    def backward(ctx, g):
        x, w = ctx.saved_tensors
        g = g.contiguous()
        gx, gw = torch.empty_like(x), torch.empty_like(w)
        LIB.dw_backward(ptr(x), ptr(w), ptr(g), ptr(gx), ptr(gw), *(ctypes.c_int(i) for i in (*x.shape, g.shape[2], g.shape[3], w.shape[2], ctx.stride)))
        return gx, gw, None


class FastDepthwise(nn.Conv2d):
    def forward(self, x):
        return Depthwise.apply(x, self.weight, self.stride[0])


def speed_up(net):
    global LIB
    LIB = library()
    for m in net.modules():
        if isinstance(m, nn.Conv2d) and m.groups == m.in_channels > 1:
            m.__class__ = FastDepthwise                                         # so that a copy of the net uses its own weights
    return net
