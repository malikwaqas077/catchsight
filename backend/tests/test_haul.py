import numpy as np
import pytest

from catchsight import core, haul, sea, vision


@pytest.fixture(scope="module")
def run():
    return vision.session(threads=2)


def test_every_fish_passes_once():
    for key, h in haul.hauls().items():
        long = haul.strip(key)
        assert len(long) == h["height"] + 2 * haul.WINDOW and haul.length(key) == len(long) - haul.WINDOW
        assert len({f["id"] for f in h["fish"]}) == len(h["fish"]) and all(0 <= f["y"] <= h["height"] for f in h["fish"])


def test_effects_keep_the_size_and_grow_with_strength():
    im = haul.frame("piled", 1560)
    for name in sea.EFFECTS:
        change = [np.abs(sea.apply(im, seed=3, **{name: k}).astype(int) - im).mean() for k in (0, 0.3, 1)]
        assert change[0] == 0 and 0 < change[1] < change[2], name
        assert (sea.apply(im, seed=3, **{name: 0.5}) == sea.apply(im, seed=3, **{name: 0.5})).all()


def test_drops_stay_on_the_lens_while_the_belt_moves():
    """The mask of changed pixels is the same in two pictures."""
    a = [np.abs(haul.frame("piled", t, drops=0.6).astype(int) - haul.frame("piled", t)).sum(2) > 0 for t in (1560, 2400)]
    both, either = (a[0] & a[1]).sum(), (a[0] | a[1]).sum()
    assert both / either > 0.7              # a drop changes nothing where the picture behind it is even


@pytest.mark.parametrize("key", ["spread", "piled", "mixed"])
def test_the_belt_is_empty_before_and_after(run, key):
    for travel in (0, haul.length(key)):
        fish, label, _ = vision.look(run, haul.frame(key, travel))
        assert len(fish) == 0 and (label > 0).mean() < 0.002


@pytest.mark.parametrize("key", ["spread", "piled", "mixed"])
def test_a_whole_haul_is_counted_and_measured(run, key):
    got, good = haul.run(run, haul.strip(key))
    true = haul.hauls()[key]["fish"]
    assert abs(len(got) - len(true)) <= 0.06 * len(true) and good > 0.95
    kinds = [np.bincount([k for k in x], minlength=6) for x in ([c.kind for c in got], [f["kind"] for f in true])]
    assert np.abs(kinds[0] - kinds[1]).sum() / 2 <= 0.12 * len(true)
    assert abs(np.mean([c.mm for c in got]) - np.mean([f["cm"] * 10 for f in true])) < 8


def test_a_blurred_lens_is_noticed(run):
    _, good = haul.run(run, haul.strip("spread"), step=600, salt=1)
    assert good < 0.3


def test_a_picture_of_any_shape_is_read(run):
    for shape in ((200, 900, 3), (900, 200, 3), (32, 32, 3)):
        fish, label, rgb = vision.look(run, np.full(shape, 190, np.uint8))
        assert rgb.shape == (core.H, core.W, 3) and label.shape == (core.GH, core.GW) and len(fish) == 0
