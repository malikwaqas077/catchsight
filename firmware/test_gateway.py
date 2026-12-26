"""Runs the gateway firmware on an emulated STM32 and plays the camera and the satellite modem.
QEMU is taken from $QEMU or the PATH."""
import json
import os
import pathlib
import random
import shutil
import socket
import subprocess
import sys
import time

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "backend"))
from catchsight import core  # noqa: E402

HERE = pathlib.Path(__file__).parent
KEY = b"catchsight-demo-key-not-a-secret"
QEMU = os.environ.get("QEMU") or shutil.which("qemu-system-arm")
pytestmark = pytest.mark.skipif(not QEMU or not (HERE / "build/gateway-emulated.elf").exists(), reason="needs QEMU and a built gateway-emulated.elf")


class Modem:
    """The part of an Iridium 9602 that the gateway uses. `script` gives the result of each send: 0 worked, 32 no network."""

    def __init__(self, port, script=()):
        self.port, self.script, self.got, self.buffer, self.loaded, self.need, self.attempts = port, list(script), [], b"", None, 0, 0

    def poll(self):
        try:
            self.buffer += self.port.recv(4096)
        except BlockingIOError:
            pass
        if self.need:
            if len(self.buffer) >= self.need + 2:
                m, s, self.buffer = self.buffer[:self.need], self.buffer[self.need:self.need + 2], self.buffer[self.need + 2:]
                ok = sum(m) & 0xFFFF == int.from_bytes(s, "big")
                self.loaded, self.need = m if ok else None, 0
                self.port.sendall(b"0\r\n\r\nOK\r\n" if ok else b"2\r\n\r\nOK\r\n")
        elif b"\r" in self.buffer:
            line, self.buffer = self.buffer.split(b"\r", 1)
            if line.startswith(b"AT+SBDWB="):
                self.need = int(line[9:])
                self.port.sendall(b"READY\r\n")
            elif line == b"AT+SBDIX":
                status = self.script.pop(0) if self.script else 0
                self.attempts += 1
                if status == 0:
                    self.got.append(self.loaded)
                self.port.sendall(b"+SBDIX: %d, 7, 0, 0, 0, 0\r\n\r\nOK\r\n" % status)


@pytest.fixture
def board(tmp_path):
    names = ["camera", "modem", "log"]
    args = [QEMU, "-M", "netduino2", "-nographic", "-monitor", "none", "-kernel", str(HERE / "build/gateway-emulated.elf")]
    for n in names:
        args += ["-serial", f"unix:{tmp_path / n},server,nowait"]
    p = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ports = {}
    for n in names:
        for _ in range(100):
            try:
                ports[n] = socket.socket(socket.AF_UNIX)
                ports[n].connect(str(tmp_path / n))
                break
            except OSError:
                time.sleep(0.05)
    ports["camera"].settimeout(10)
    ports["modem"].setblocking(False)
    ports["log"].setblocking(False)
    yield ports
    p.kill()
    p.wait()


def haul(n, fish, rng):
    h = core.Haul(vessel=77001, start=1798200000 + 7200 * n, lat=550123, lon=-14321, haul=n, minutes=95, good=97)
    c = [core.Catch(i + 1, rng.randrange(6), int(rng.gauss(330, 50)), 6, rng.choice([0, 0, 0, 2]), 93) for i in range(fish)]
    return h, c


def until(modem, done, seconds=25):
    end = time.time() + seconds
    while not done() and time.time() < end:
        modem.poll()
        time.sleep(0.002)
    assert done()


def same(message, h, catches):
    g, last = core.unpack(message, KEY)
    for c in catches:
        core.add(h, c)
    h.sequence = g.sequence
    assert core.pack(h, KEY, last) == message               # the chip and this computer agree on every byte
    return g, last


def test_a_haul_reaches_the_satellite(board):
    rng, modem = random.Random(5), Modem(board["modem"])
    h, c = haul(1, 420, rng)
    for f in core.wire(h, c):
        board["camera"].sendall(f)
    until(modem, lambda: modem.got)
    g, last = same(modem.got[0], h, c)
    assert g.fish == 420 and g.sequence == 1 and last == bytes(4)


def test_no_network_then_everything_arrives_in_order(board):
    rng, modem = random.Random(6), Modem(board["modem"], [32, 32, 18, 32])
    hauls = [haul(n, 60, rng) for n in range(4)]
    for h, c in hauls:
        for f in core.wire(h, c):
            board["camera"].sendall(f)
    until(modem, lambda: len(modem.got) == 4)
    assert modem.attempts == 8
    before = bytes(4)
    for n, (m, (h, c)) in enumerate(zip(modem.got, hauls)):
        g, last = same(m, h, c)
        assert g.haul == n and g.sequence == n + 1 and last == before
        before = core.tag(m)


def test_noise_on_the_wire_does_not_change_the_count(board):
    """Broken frames are dropped, never misread. The count is then short, so the camera's own total would show it."""
    rng, modem = random.Random(7), Modem(board["modem"])
    h, c = haul(1, 200, rng)
    frames, kept = list(core.wire(h, c)), []
    for i, f in enumerate(frames):
        if 0 < i <= 200 and i % 10 == 0:
            b = bytearray(f)
            b[rng.randrange(3, len(b))] ^= 1 << rng.randrange(8)
            f = bytes(b)
        elif 0 < i <= 200:
            kept.append(c[i - 1])
        board["camera"].sendall(f + (rng.randbytes(3).replace(b"\x7e", b"\x00") if i % 7 == 0 else b""))
    until(modem, lambda: modem.got)
    g, _ = same(modem.got[0], h, kept)
    assert g.fish == 180


@pytest.mark.skipif("WIRE" not in os.environ, reason="needs the output of the camera program in $WIRE")
def test_the_camera_program_talks_to_the_gateway(board):
    """What edge/main.cc wrote for a haul goes in, and the message has the same fish."""
    data, fish = pathlib.Path(os.environ["WIRE"]).read_bytes(), json.loads(pathlib.Path(os.environ["FISH"]).read_text())
    modem = Modem(board["modem"])
    board["camera"].sendall(data)
    until(modem, lambda: modem.got)
    g, _ = core.unpack(modem.got[0], KEY)
    assert g.vessel == 77001 and g.fish == len(fish) and list(g.count) == [sum(f[0] == k for f in fish) for k in range(6)]
    assert g.review == sum(f[2] > 0 for f in fish)
    print(len(modem.got[0]), "bytes for", g.fish, "fish")
