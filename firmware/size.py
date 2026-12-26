"""Flash and RAM used by an ELF file. Without one: the last board build, as JSON."""
import json
import pathlib
import struct
import sys

b = pathlib.Path(sys.argv[1] if sys.argv[1:] else pathlib.Path(__file__).parent / "build/gateway.elf").read_bytes()
at, size, n = struct.unpack_from("<I", b, 32)[0], *struct.unpack_from("<HH", b, 46)
flash = ram = 0
for i in range(n):
    _, kind, flags, _, _, length = struct.unpack_from("<6I", b, at + i * size)
    if flags & 2:                                       # takes memory on the chip
        writable = flags & 1
        ram += length if writable else 0
        flash += length if kind != 8 else 0             # 8: starts as zeros, not stored
print(f"flash {flash} bytes, RAM {ram} bytes and the stack" if sys.argv[1:] else json.dumps(dict(flash=flash, ram=ram)))
