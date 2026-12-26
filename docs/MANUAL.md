# Manual

**The catch.** Choose a haul and press "Run the belt". Each fish is tinted by kind, with its name and length in centimetres. A dark red label means below the minimum size. A fish counts once, when it leaves at the bottom. At the end the count is set beside the true one. Move the sliders at any time, also while the belt runs.

**Rough seas.** How both networks do as conditions get worse. The pictures show each condition at strength 0.8.

**On the boat.** Press "Start timing" to run both networks on your own device. On a phone this is an ARM chip.

**To shore.** Your last haul, split into three messages. Press a byte to damage it, or lose message 2, and see what the office notices. Then change the logbook numbers.

**Business case.** The first box holds my own guesses. The second comes from a published study. Change either.

## To add a kind of fish
1. Add photos with outlines and lengths, in the format that `train/data.py` reads.
2. Add the name to `CLASSES` in `train/net.py`, to `NAMES` and `MINIMUM` in `backend/catchsight/core.py`, to `MINIMUM` in `edge/main.cc`, and a colour in `frontend/src/lib/kinds.ts`. Raise `CS_KINDS` in `core/catch.h`.
3. Update the shore server before the boats. A server with fewer kinds refuses a message with more.
4. Train, export, calibrate, report. The commands are in the README.

## To move the camera
Lengths depend on the distance from camera to belt. Lay a ruler on the belt, count the pixels, and set `PX_PER_CM` in `core.py` and `main.cc`. Photograph the clean, empty belt and set `REFERENCE` in `haul.py` with `train/calibrate.py`. On the boat, give the same number to the camera program as its last argument.

## Service
`CATCHSIGHT_BASE_PATH` serves the app from another path. `CATCHSIGHT_CORE` points to a ready-built C core, so that no compiler is needed. Nothing is stored. Pictures sent to `/look` are read, answered and dropped.
