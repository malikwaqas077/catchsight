import hashlib
import hmac
import random

import numpy as np
import pytest

from catchsight import core

KEY = b"catchsight-demo-key-not-a-secret"


def random_haul(rng, most=400, spread=8):
    h = core.Haul(vessel=rng.randrange(2**32), start=rng.randrange(2**32), lat=rng.randint(-900000, 900000), lon=rng.randint(-1800000, 1800000),
                  sequence=rng.randrange(65536), haul=rng.randrange(65536), minutes=rng.randrange(65536), good=rng.randint(0, 100))
    middle = [rng.randint(20, 60) * 10 for _ in range(6)]
    for i in range(rng.randint(0, most)):
        k = rng.randrange(6)
        core.add(h, core.Catch(i, k, int(rng.gauss(middle[k], spread * 10)), 5, rng.choice([0, 0, 2]), 90))
    return h


def test_hmac_matches_python():
    rng = random.Random(0)
    for n in [0, 1, 55, 56, 63, 64, 65, 119, 120, 340, 1000]:
        d, k = rng.randbytes(n), rng.randbytes(rng.choice([1, 32, 64, 65, 100]))
        assert core.hmac(k, d) == hmac.new(k, d, hashlib.sha256).digest()


def test_message_survives_the_trip():
    rng = random.Random(1)
    for _ in range(500):
        h = random_haul(rng)
        m = core.pack(h, KEY, b"abcd")
        assert 0 < len(m) <= core.MESSAGE
        g, last = core.unpack(m, KEY)
        assert last == b"abcd"
        for f in ("vessel", "start", "lat", "lon", "sequence", "haul", "minutes", "good", "fish", "review"):
            assert getattr(g, f) == getattr(h, f), f
        for k in range(6):
            assert (g.count[k], g.below[k], g.close[k]) == (h.count[k], h.below[k], h.close[k])
            assert sum(g.bins[k]) == h.count[k]
            if g.bin_cm == 1:
                assert list(g.bins[k]) == list(h.bins[k])


def test_a_huge_mixed_haul_still_fits():
    h = core.Haul(vessel=1)
    for k in range(6):
        for cm in range(5, 125):
            for _ in range(200):
                core.add(h, core.Catch(0, k, cm * 10, 5, 0, 90))
    m = core.pack(h, KEY)
    g, _ = core.unpack(m, KEY)
    assert g.bin_cm > 1 and g.fish == h.fish == 65535 and len(m) <= 340


def test_every_changed_bit_is_noticed():
    m = core.pack(random_haul(random.Random(2)), KEY)
    for i in range(len(m) * 8):
        bad = bytearray(m)
        bad[i // 8] ^= 1 << i % 8
        with pytest.raises(ValueError):
            core.unpack(bytes(bad), KEY)
    with pytest.raises(ValueError, match="signature"):
        core.unpack(m, b"another key")


def test_rubbish_is_refused():
    rng = random.Random(3)
    for _ in range(3000):
        with pytest.raises(ValueError):
            core.unpack(rng.randbytes(rng.randint(0, 340)), KEY)


def test_signed_rubbish_never_reads_outside():
    """A device with the right key but broken software."""
    rng = random.Random(4)
    for _ in range(3000):
        b = b"\x01" + rng.randbytes(rng.randint(43, 327))
        m = b + core.hmac(KEY, b)[:12]
        try:
            core.unpack(m, KEY)
        except ValueError as e:
            assert "damaged" in str(e)


def fake(fish):
    """Perfect network output for (x, y, length, width, kind) in input pixels, lying along x."""
    kind, mid = np.full((7, 80, 96), -5.0, np.float32), np.full((80, 96), -9.0, np.float32)
    off, length = np.zeros((2, 80, 96), np.float32), np.zeros((80, 96), np.float32)
    kind[0] = 5
    ys, xs = np.mgrid[0:80, 0:96]
    for x, y, long, wide, k in fish:
        cx, cy = x / 4 - 0.5, y / 4 - 0.5
        m = ((xs - cx) / (long / 8)) ** 2 + ((ys - cy) / (wide / 8)) ** 2 <= 1
        kind[0][m], kind[k + 1][m], off[0][m], off[1][m], length[m] = -5, 5, (cx - xs[m]) / 8, (cy - ys[m]) / 8, long / 100
        mid = np.maximum(mid, 4 - ((xs - cx) ** 2 + (ys - cy) ** 2))
    return kind, mid, off, length


def test_decode_finds_what_was_drawn():
    want = [(100, 60, 120, 30, 3), (250, 60, 140, 28, 1), (120, 120, 90, 24, 4), (300, 250, 150, 40, 5)]
    got, label = core.decode(*fake(want))
    assert len(got) == 4 and label.max() == 4
    for x, y, long, _, k in want:
        g = min(got, key=lambda f: (f.x - x) ** 2 + (f.y - y) ** 2)
        assert abs(g.x - x) < 3 and abs(g.y - y) < 3 and g.kind == k and abs(g.length - long) < 0.5 and g.edge == 0


def test_decode_with_too_many_peaks_keeps_the_strongest():
    kind, mid, off, length = fake([])
    rng = np.random.default_rng(0)
    for i, (y, x) in enumerate((y, x) for y in range(2, 77, 7) for x in range(2, 96, 9)):
        mid[y, x] = i * 0.01
        kind[0, y - 2:y + 3, x - 2:x + 3], kind[1 + i % 6, y - 2:y + 3, x - 2:x + 3] = -5, 5
    got, _ = core.decode(kind, mid, off, length + 0.5)
    assert len(got) == 64 and min(f.score for f in got) > (mid > -1).sum() * 0.01 - 0.66
    core.decode(*(rng.normal(0, 50, a.shape).astype(np.float32) for a in (kind, mid, off, length)))
    core.decode(*(np.full(a.shape, np.nan, np.float32) for a in (kind, mid, off, length)))


@pytest.mark.parametrize("speed", [20, 45, 80])
def test_each_fish_is_counted_once(speed):
    rng = np.random.default_rng(speed)
    fish = [(rng.uniform(70, 310), -60 - 45 * i, rng.uniform(80, 130), 30, int(rng.integers(6))) for i in range(40)]
    counter, got, moved = core.Counter(), [], 0
    while moved < 45 * 40 + 600:
        moved += speed
        seen = [(x, y + moved, a, b, k) for x, y, a, b, k in fish if 0 < y + moved < 320]
        got += counter.step(core.decode(*fake(seen))[0], speed)
    got += counter.end()
    assert len(got) == 40
    assert sorted(c.kind for c in got) == sorted(f[4] for f in fish)
    want = np.sort([f[2] / core.PX_PER_CM * 10 for f in fish])
    assert np.abs(np.sort([c.mm for c in got]) - want).max() <= 2


def test_close_to_the_minimum_asks_a_person():
    c = core.Counter()
    out = []
    for cm in (33.0, 34.5, 35.5, 37.0):
        for y in (80, 160, 240):
            out += c.step([core.Fish(3, 3.0, 200, y, cm * core.PX_PER_CM, 0.95, 300, 0)], 80)
        out += c.end()
    assert [x.reason for x in out] == [0, 2, 2, 0]


def test_a_fish_seen_for_a_short_way_is_not_counted():
    """Where fish cross, the network sometimes sees one too many for a few pictures."""
    c, out = core.Counter(), []
    for n, y in enumerate(range(20, 320, 40)):
        out += c.step([core.Fish(3, 3.0, 100, y, 110, 0.95, 300, 0)] + ([core.Fish(3, 3.0, 300, y, 110, 0.95, 300, 0)] if n < 4 else []), 40)
    assert len(out + c.end()) == 1
