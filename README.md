# CatchSight

Names, counts and measures the catch on the boat, and sends each haul home in one satellite message.

**[Live demo](https://waqas-thinkcentre-m91p.tail92ae0.ts.net/catchsight/)** · **[Two-minute video](https://github.com/malikwaqas077/catchsight/releases/tag/v0.1.0)** · [Method](docs/METHOD.md) · [Manual](docs/MANUAL.md)

![The catch page](docs/catch.png)

A self-initiated demo by Waqas Ahmad for the Newcastle University and Succorfish KTP (30013). It is not connected to either. The fish are real photos from the AutoFish data set. **The belt, the weather, the modem and the satellite are simulated, and nothing has been on a vessel.**

## What it does
| | |
|---|---|
| **Catch** | Outlines, names, counts and measures fish on a moving belt, in the browser. Add drops, salt, shaking or darkness and watch it cope, or say that it cannot. |
| **Rough seas** | The same network trained with and without sea conditions, tested on fish neither has seen. |
| **On the boat** | C++ on ARM64 with an 8-bit network, and C firmware for an STM32 gateway. |
| **To shore** | A signed haul report of at most 340 bytes. Damage a byte or lose a message and the office notices. |
| **Business case** | Costs from a published WWF study, with the cases where it does not pay. |

## Results on fish it had never seen
| 3,759 fish in 300 photos | Found | Right kind | Length error |
|---|---|---|---|
| Fish apart | 99.9% | 96.2% | 0.73 cm |
| Fish in piles | 94.1% | 89.9% | 1.5 cm |
| All, 8-bit network (1.7 MB) | 97.0% | 93.2% | 1.1 cm |
| All, before shrinking (5.3 MB) | 97.2% | 93.2% | 1.1 cm |

- **Whole hauls:** 5,625 counted of 5,639 fish on 60 simulated belts. The worst haul was 3.2% out. About 16% of fish are left for a person to check.
- **Rough seas:** with simulated drops, salt, shaking or darkness at full strength, 93% of fish are found on average, against 33% for the same network trained on clean photos. On clean pictures the clean one names more fish correctly (96.3% against 93.5%). Neither was trained on glare, and both suffer from it.
- **Most common mistake:** haddock and cod taken for each other.
- **Speed:** 24 ms a picture on one core of an ARM64 server (45 ms before shrinking). A camera board will be slower and has not been timed.
- **Gateway:** 4.7 KB of flash and 6.8 KB of memory.

The sea-trained network saw the same kind of simulated trouble in training, so expect a smaller lead on a real deck.

## How it fits together
```
camera ─ C++ on ARM64 ─ network (ONNX, 8 bit) ─ catch.c ─ serial ─ STM32 gateway ─ catch.c ─ satellite ─ shore server ─ catch.c
                                                                                              browser: the same network and catch.c in WebAssembly
```

## Run it
```
docker compose up --build        # http://localhost:8521/catchsight/
```
For development: `cd backend && uv sync && uv run uvicorn catchsight.api:app --port 8521`, and `cd frontend && npm ci && npm run dev`.

## Train it again
```
cd train && uv sync && source .venv/bin/activate
python fetch.py && python make_hauls.py
python train.py --out sea --rough 0.6 && python train.py --out clean --rough 0
python export.py sea ../backend/catchsight/data/fish && python export.py clean build/clean
python calibrate.py ../backend/catchsight/data/fish-int8.onnx      # then set REFERENCE in haul.py
python report.py
```
Two to three hours for each network on four processor cores.

## Tests
`pytest` for the core, the messages, the hauls and the API. Vitest for the browser core and the costs. Playwright for the pages, accessibility and phone width. CI also builds the camera program on ARM64, compares its answers with a PC, and sends a haul through the firmware on an emulated STM32.

## Limits
One laboratory belt, five kinds of fish, simulated weather, no real vessel, no certified hardware. The *Limits* page has the full list and how a real trial could start.

## Licence
Code: MIT. Photos: AutoFish, Bengtson and others 2025, Aalborg University, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed (cut, joined, shrunk).
