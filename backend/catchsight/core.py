"""Python's door to core/catch.c. The same C file runs on the camera computer, the gateway and in the browser."""
import ctypes as C
import os
import pathlib
import struct
import subprocess

import numpy as np

HERE = pathlib.Path(__file__).parent
SRC = HERE.parents[1] / "core"
NAMES = ["horse mackerel", "whiting", "haddock", "cod", "hake", "other"]
# Minimum conservation reference sizes in mm, UK waters, North Sea where it differs (gov.uk, read December 2026). 0: not checked.
MINIMUM = [150, 270, 300, 350, 270, 0]
MARGIN = 10                                     # mm: closer than this to the minimum, a person decides
W, H, GW, GH, KINDS, FISH, BINS, MESSAGE = 384, 320, 96, 80, 6, 64, 128, 340
PX_PER_CM = 12.40 * W / 1232


def build():
    so = pathlib.Path(os.environ.get("CATCHSIGHT_CORE", HERE / "_core.so"))
    if SRC.exists() and (not so.exists() or so.stat().st_mtime < max((SRC / f).stat().st_mtime for f in ("catch.c", "catch.h"))):
        part = so.with_suffix(f".{os.getpid()}")
        subprocess.run([os.environ.get("CC", "cc"), "-std=c99", "-O2", "-shared", "-fPIC", str(SRC / "catch.c"), "-o", str(part)], check=True)
        part.rename(so)
    return C.CDLL(str(so))


class Fish(C.Structure):
    _fields_ = [("kind", C.c_int32), *[(n, C.c_float) for n in ("score", "x", "y", "length", "share")], ("cells", C.c_int32), ("edge", C.c_int32)]


class Health(C.Structure):
    _fields_ = [("light", C.c_float), ("detail", C.c_float), ("blind", C.c_float), ("tiles", C.c_int32)]


class Track(C.Structure):
    _fields_ = [(n, C.c_int32) for n in ("used", "id", "seen", "missed", "whole")] + [("x", C.c_float), ("y", C.c_float), ("votes", C.c_float * KINDS),
                                                                                     ("length", C.c_float), ("weight", C.c_float), ("score", C.c_float), ("way", C.c_float)]


class Catch(C.Structure):
    _fields_ = [(n, C.c_int32) for n in ("id", "kind", "mm", "seen", "reason", "share")]


class Belt(C.Structure):
    _fields_ = [("t", Track * FISH), ("next", C.c_int32), ("px_per_cm", C.c_float), ("minimum_mm", C.c_int32 * KINDS), ("margin_mm", C.c_int32)]


class Haul(C.Structure):
    _fields_ = [("vessel", C.c_uint32), ("start", C.c_uint32), ("lat", C.c_int32), ("lon", C.c_int32),
                *[(n, C.c_uint16) for n in ("sequence", "haul", "minutes", "good", "fish", "review", "bin_cm")],
                *[(n, C.c_uint16 * KINDS) for n in ("count", "below", "close")], ("bins", (C.c_uint16 * BINS) * KINDS)]


LIB = build()
LIB.cs_check.argtypes = [C.c_void_p, C.c_void_p, C.c_float, C.c_void_p]
LIB.cs_belt_start.argtypes = [C.c_void_p, C.c_float, C.c_int32, C.c_void_p]
LIB.cs_belt_step.argtypes = [C.c_void_p, C.c_void_p, C.c_int, C.c_float, C.c_int, C.c_void_p]
LIB.cs_crc16.restype = C.c_uint16
MINIMUM_C = (C.c_int32 * KINDS)(*MINIMUM)
ERRORS = {1: "wrong size", 2: "unknown version", 3: "signature does not match", 4: "damaged"}


def decode(kind, middle, offset, length):
    """Network output (without the batch axis) to a list of fish and a map that says which fish each cell belongs to."""
    a = [np.ascontiguousarray(v, np.float32) for v in (kind, middle, offset, length)]
    assert [v.size for v in a] == [(KINDS + 1) * GW * GH, GW * GH, 2 * GW * GH, GW * GH]
    label, out = np.zeros((GH, GW), np.uint8), (Fish * FISH)()
    n = LIB.cs_decode(*(v.ctypes.data_as(C.c_void_p) for v in a), label.ctypes.data_as(C.c_void_p), out)
    return out[:n], label


def check(rgb, label, reference):
    h = Health()
    rgb, label = np.ascontiguousarray(rgb, np.uint8), np.ascontiguousarray(label, np.uint8)
    assert rgb.shape == (H, W, 3) and label.shape == (GH, GW)
    LIB.cs_check(rgb.ctypes.data_as(C.c_void_p), label.ctypes.data_as(C.c_void_p), reference, C.byref(h))
    return h


class Counter:
    def __init__(self, px_per_cm=PX_PER_CM, minimum=MINIMUM, margin=MARGIN):
        self.b, self.out = Belt(), (Catch * FISH)()
        LIB.cs_belt_start(C.byref(self.b), px_per_cm, margin, (C.c_int32 * KINDS)(*minimum))

    @staticmethod
    def _copy(items):
        return [Catch.from_buffer_copy(i) for i in items]

    def step(self, fish, moved, good=True):
        n = LIB.cs_belt_step(C.byref(self.b), (Fish * max(1, len(fish)))(*fish), len(fish), moved, int(good), self.out)
        return self._copy(self.out[:n])

    def end(self):
        return self._copy(self.out[:LIB.cs_belt_end(C.byref(self.b), self.out)])


def add(haul, c, minimum=MINIMUM_C, margin=MARGIN):
    LIB.cs_haul_add(C.byref(haul), C.byref(c), minimum, margin)


def pack(haul, key, last=bytes(4)):
    b = (C.c_uint8 * MESSAGE)()
    return bytes(b[:LIB.cs_pack(C.byref(haul), key, len(key), last, b)])


def unpack(message, key):
    """Gives the haul and the tag of the message before it. Raises ValueError for anything not signed with the key."""
    h, last = Haul(), (C.c_uint8 * 4)()
    e = LIB.cs_unpack(message, len(message), key, len(key), C.byref(h), last)
    if e:
        raise ValueError(ERRORS[e])
    return h, bytes(last)


def tag(message):
    return message[-12:-8]


def hmac(key, data):
    b = (C.c_uint8 * 32)()
    LIB.cs_hmac(key, len(key), data, len(data), b)
    return bytes(b)


def frame(kind, body):
    b = (C.c_uint8 * 80)()
    return bytes(b[:LIB.cs_frame(kind, body, len(body), b)])


def wire(haul, catches, minimum=MINIMUM, margin=MARGIN):
    """What the camera computer sends to the gateway for one haul."""
    yield frame(1, struct.pack("<IIiiHH6H", haul.vessel, haul.start, haul.lat, haul.lon, haul.haul, margin, *minimum))
    for c in catches:
        yield frame(2, struct.pack("<HBHBBB", c.id & 0xFFFF, c.kind, max(0, c.mm), min(255, c.seen), c.reason, c.share))
    yield frame(3, struct.pack("<HB", haul.minutes, haul.good))
