"""HTTP layer. No accounts and nothing is stored. Pictures sent here are read, answered and dropped."""
import functools
import json
import os
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Annotated

import cv2
import numpy as np
from fastapi import APIRouter, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import __version__, core, haul, vision

BASE = os.getenv("CATCHSIGHT_BASE_PATH", "/catchsight")
DIST = Path(os.getenv("CATCHSIGHT_FRONTEND_DIST", Path(__file__).parents[2] / "frontend" / "dist"))
KEY = b"catchsight-demo-key-not-a-secret"               # public on purpose, so that visitors can sign and break messages
MOST = 8_000_000
SLOTS = threading.BoundedSemaphore(3)
LOCK = threading.Lock()
FRAMES: OrderedDict[tuple, bytes] = OrderedDict()
MODELS = {"int8": "fish-int8.onnx", "fp32": "fish-fp32.onnx"}
Strength = Annotated[float, Query(ge=0, le=1)]


class Shore(BaseModel):
    model_config = ConfigDict(extra="forbid")
    messages: list[Annotated[str, Field(max_length=2 * core.MESSAGE + 40, pattern=r"^([0-9a-f]{2})*$")]] = Field(min_length=1, max_length=40)


class busy:
    """A few pictures at a time on this small computer. The rest wait their turn."""

    def __enter__(self):
        if not SLOTS.acquire(timeout=30):
            raise HTTPException(503, "The computer behind this demo is busy. Please try again in a minute.")

    def __exit__(self, *a):
        SLOTS.release()


@functools.lru_cache(maxsize=1)
def results():
    return json.loads((vision.MODELS / "results.json").read_text())


@functools.lru_cache(maxsize=1)
def brain():
    return vision.session(threads=2)


def read_haul(message: str):
    h, last = core.unpack(bytes.fromhex(message), KEY)
    kinds = [dict(kind=k, count=h.count[k], below=h.below[k], close=h.close[k], bins=[[i, n] for i, n in enumerate(h.bins[k]) if n]) for k in range(core.KINDS) if h.count[k]]
    return dict(vessel=h.vessel, start=h.start, lat=h.lat / 1e4, lon=h.lon / 1e4, sequence=h.sequence, haul=h.haul, minutes=h.minutes, good=h.good, fish=h.fish, review=h.review,
                bin_cm=h.bin_cm, kinds=kinds), last


api = APIRouter(prefix="/api")


@api.get("/health")
def health() -> dict:
    return dict(ok=True, version=__version__)


@api.get("/info")
def info() -> dict:
    return dict(version=__version__, names=core.NAMES, minimum=core.MINIMUM, margin=core.MARGIN, px_per_cm=core.PX_PER_CM, window=haul.WINDOW, message=core.MESSAGE, key=KEY.decode(),
                reference=haul.REFERENCE, limits=dict(light=haul.LIGHT, blind=haul.BLIND), hauls=[h | dict(length=haul.length(k)) for k, h in haul.hauls().items()], results=results())


@api.get("/frame/{key}")
def frame(key: str, travel: Annotated[int, Query(ge=0, le=20000)], drops: Strength = 0, salt: Strength = 0, shake: Strength = 0, dark: Strength = 0, glare: Strength = 0) -> Response:
    if key not in haul.hauls():
        raise HTTPException(404, "There is no such haul.")
    sea = {k: round(v, 2) for k, v in dict(drops=drops, salt=salt, shake=shake, dark=dark, glare=glare).items() if v}
    name = (key, travel, *sea.items())
    with LOCK:
        data = FRAMES.get(name)
    if data is None:
        with busy():
            data = cv2.imencode(".jpg", haul.frame(key, travel, size=(924, 771), **sea), [cv2.IMWRITE_JPEG_QUALITY, 84])[1].tobytes()
        with LOCK:
            FRAMES[name] = data
            while len(FRAMES) > 500:
                FRAMES.popitem(last=False)
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@api.get("/model/{name}")
def model(name: str) -> FileResponse:
    if name not in MODELS:
        raise HTTPException(404, "There is no such network.")
    return FileResponse(vision.MODELS / MODELS[name], media_type="application/octet-stream", headers={"Cache-Control": "public, max-age=3600"})


@api.post("/look")
def look(file: Annotated[UploadFile, File()]) -> dict:
    """The same network on the server, for one picture."""
    data = np.frombuffer(file.file.read(MOST + 1), np.uint8)
    im = cv2.imdecode(data, cv2.IMREAD_COLOR) if len(data) else None
    if im is None or min(im.shape[:2]) < 32:
        raise HTTPException(422, "This is not a picture that can be read. JPEG and PNG work.")
    if max(im.shape[:2]) > 8000:
        raise HTTPException(422, "The picture is too large. 8000 pixels is the most.")
    with busy():
        fish, label, rgb = vision.look(brain(), im)
    h = core.check(rgb, label, haul.REFERENCE)
    return dict(fish=[dict(kind=f.kind, x=f.x, y=f.y, cm=f.length / core.PX_PER_CM, share=f.share, score=f.score) for f in fish], light=h.light, blind=h.blind)


@api.post("/shore")
def shore(a: Shore) -> dict:
    """What the office does with messages in the order they arrive: check each signature, then look for gaps."""
    out, before = [], None
    for m in a.messages:
        try:
            h, last = read_haul(m)
        except ValueError as e:
            out.append(dict(ok=False, why=str(e)))
            continue
        mark = core.tag(bytes.fromhex(m))
        gap = 0
        if before and h["vessel"] == before["vessel"]:
            gap = (h["sequence"] - before["sequence"] - 1) % 65536
            linked = last == before["mark"]
        else:
            linked = None                               # first message seen from this vessel
        out.append(dict(ok=True, haul=h, missing=gap, follows=linked))
        before = dict(vessel=h["vessel"], sequence=h["sequence"], mark=mark)
    return dict(messages=out)


app = FastAPI(title="CatchSight", version=__version__, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware, minimum_size=2000, compresslevel=5)


@app.middleware("http")
async def guard(request, call_next):
    if int(request.headers.get("content-length") or 0) > MOST + 20_000:
        return JSONResponse({"detail": "The file is larger than 8 MB."}, 413)
    r = await call_next(request)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["Cross-Origin-Opener-Policy"] = "same-origin"                     # these two let the browser use several cores
    r.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
    r.headers["Content-Security-Policy"] = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                                            "connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'")
    return r


app.include_router(api, prefix=BASE)


@app.get("/")
def root():
    return RedirectResponse(BASE + "/")


if DIST.exists():
    app.mount(BASE, StaticFiles(directory=DIST, html=True))
