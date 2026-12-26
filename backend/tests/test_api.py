import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from catchsight import api, core, haul

B = api.BASE + "/api"


@pytest.fixture(scope="module")
def web():
    return TestClient(api.app)


def report(n, key=api.KEY, last=bytes(4), vessel=5):
    h = core.Haul(vessel=vessel, start=1798200000 + n, lat=550123, lon=-14321, sequence=n, haul=n, minutes=90, good=98)
    for i in range(30):
        core.add(h, core.Catch(i, i % 6, 250 + 5 * i, 5, 0, 95))
    return core.pack(h, key, last)


def test_info_has_everything_the_pages_need(web):
    r = web.get(B + "/info")
    d = r.json()
    assert r.status_code == 200 and len(d["hauls"]) == 3 and len(d["names"]) == len(d["minimum"]) == 6
    assert {"test", "kb", "confusion", "sea", "hauls", "gateway", "speed"} <= set(d["results"])
    assert r.headers["cross-origin-opener-policy"] == "same-origin" and "frame-ancestors 'none'" in r.headers["content-security-policy"]


def test_a_frame_is_a_picture_and_is_kept(web):
    a = web.get(B + "/frame/piled", params=dict(travel=1560, salt=0.4))
    assert a.status_code == 200 and cv2.imdecode(np.frombuffer(a.content, np.uint8), 1).shape == (771, 924, 3)
    assert ("piled", 1560, ("salt", 0.4)) in api.FRAMES
    assert web.get(B + "/frame/piled", params=dict(travel=1560, salt=0.4)).content == a.content


@pytest.mark.parametrize("path,code", [("/frame/nothing?travel=1", 404), ("/frame/piled?travel=-1", 422), ("/frame/piled?travel=1&salt=2", 422), ("/frame/piled?travel=1&dark=nan", 422),
                                       ("/model/../api.py", 404), ("/model/other", 404), ("/frame/piled", 422)])
def test_wrong_requests_are_refused(web, path, code):
    assert web.get(B + path).status_code == code


def test_models_are_served(web):
    for n in ("int8", "fp32"):
        assert len(web.get(f"{B}/model/{n}").content) > 1_000_000


def test_the_server_reads_a_picture(web):
    jpg = cv2.imencode(".jpg", haul.frame("spread", 2400))[1].tobytes()
    d = web.post(B + "/look", files=dict(file=("a.jpg", jpg))).json()
    assert len(d["fish"]) > 5 and all(10 < f["cm"] < 80 for f in d["fish"])


@pytest.mark.parametrize("data", [b"", b"not a picture", b"\xff\xd8\xff" + bytes(50)])
def test_files_that_are_not_pictures_are_refused(web, data):
    assert web.post(B + "/look", files=dict(file=("a.jpg", data))).status_code == 422


def test_large_files_are_refused(web):
    assert web.post(B + "/look", files=dict(file=("a.jpg", bytes(9_000_000)))).status_code == 413


def test_the_office_checks_signature_order_and_link(web):
    a = report(1)
    b = report(2, last=core.tag(a))
    c = report(3, last=core.tag(b))
    ask = lambda *m: web.post(B + "/shore", json=dict(messages=[x.hex() for x in m])).json()["messages"]  # noqa: E731
    whole = ask(a, b, c)
    assert [(m["ok"], m["missing"], m["follows"]) for m in whole] == [(True, 0, None), (True, 0, True), (True, 0, True)]
    assert whole[0]["haul"]["fish"] == 30 and sum(k["count"] for k in whole[0]["haul"]["kinds"]) == 30
    lost = ask(a, c)
    assert lost[1]["missing"] == 1 and not lost[1]["follows"]
    swapped = ask(a, report(2, last=b"abcd"))                    # signed with the right key, but not made after the first
    assert swapped[1]["ok"] and swapped[1]["missing"] == 0 and swapped[1]["follows"] is False


def test_every_changed_byte_is_noticed(web):
    m = report(1)
    bad = [m[:i] + bytes([m[i] ^ 1]) + m[i + 1:] for i in range(len(m))]
    for n in range(0, len(bad), 40):
        r = web.post(B + "/shore", json=dict(messages=[x.hex() for x in bad[n:n + 40]])).json()["messages"]
        assert not any(x["ok"] for x in r)
    assert not web.post(B + "/shore", json=dict(messages=[report(1, key=b"another key").hex()])).json()["messages"][0]["ok"]


@pytest.mark.parametrize("body", [{}, {"messages": []}, {"messages": ["xyz"]}, {"messages": ["0"]}, {"messages": ["a" * 5000]}, {"messages": [""] * 41}, {"messages": ["00"], "more": 1}])
def test_bad_shore_requests(web, body):
    assert web.post(B + "/shore", json=body).status_code == 422


def test_a_short_message_is_an_answer_and_not_a_crash(web):
    for m in ("", "00", "01" * 20):
        r = web.post(B + "/shore", json=dict(messages=[m]))
        assert r.status_code == 200 and not r.json()["messages"][0]["ok"], m
