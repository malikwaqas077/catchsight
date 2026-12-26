# How CatchSight works, and why

## 1. Photos and splits
AutoFish (Bengtson and others, 2025, CC BY 4.0) has photos of fish on a white slatted belt, with an outline, a kind and a measured length for every fish. They come in 25 groups. No fish is in two groups.
The test groups are the ones the authors chose (10, 14, 20, 21, 22). Groups 1, 6, 11, 17 and 25 are used to choose settings. The other fifteen are used for training. Every figure in the app comes from the test groups.

Kinds follow the paper: horse mackerel, whiting, haddock, cod, hake and other. Saithe joins “other”.

**Scale.** The squares of the calibration board seem to be about 4 cm, not the 2 cm first assumed. The scale is therefore taken from the measured lengths of the training fish: 12.40 pixels a centimetre in the half-size photos.

## 2. The network
`train/net.py` is MobileNetV2 with a small decoder. For each 4 by 4 pixel cell of a 384 by 320 picture it gives four answers: which kind, whether this is the middle of a fish, where the middle is, and how long the **whole** fish is.
Cells that point to the same middle become one fish. So a fish that is half hidden still gets a full length, and touching fish come apart without a costly search over boxes.

It was trained on four old processor cores without a graphics card. `train/dw.c` holds a hand-written depthwise convolution that made this possible. `train/test_dw.py` compares it with PyTorch's own.

## 3. Shrinking
`train/export.py` turns the weights into 8-bit whole numbers, one scale per channel, calibrated on 96 training photos. The last layers stay in floating point: they are tiny, and lengths need finer steps than 8 bits give.

## 4. Sea conditions
`backend/catchsight/sea.py` draws drops, dried salt, shaking, darkness and glare. One network was trained with them and one without, otherwise the same way, with the usual small changes of light, colour and angle in both. Both are tested on the same fish under the same conditions.
The first network saw the same *kind* of simulated trouble in training, so its advantage on a real deck may be smaller. It also has a price: on clean pictures the network trained without sea conditions names a few more fish correctly. Neither was trained on glare.

## 5. Is the picture good enough?
The clean belt has a known pattern, measured once on the validation photos. `cs_check` looks only at cells where the network sees no fish and measures how much of that pattern is left. If too much is lost, or it is too dark, the picture is marked and the crew is told. No second network is needed. The two limits were set on the validation photos, at the point where names and lengths start to suffer.

## 6. Counting once
The belt's encoder says how far it moved, so each fish is looked for where it must be now. It collects votes for its kind and an average of its length, with more weight when it is whole. It is counted when it leaves at the bottom, but only if it was seen for about two thirds of the way across. Where piled fish cross, the network sometimes sees one too many for a few pictures. Without this rule piled hauls came out 8% too high on the validation fish, with it 0.2%.
A person is asked when the kind is unsure, the length is close to the minimum size, the fish was seen too briefly, or the picture was poor.

## 7. One C file
`core/catch.c` has no libraries and uses no memory allocation. It runs in the camera program (C++, ARM64), the gateway (STM32F205), the browser (WebAssembly) and the shore server. `test_same_bytes` checks that the same haul gives the same bytes.

## 8. The message
At most 340 bytes, the limit of an Iridium short burst message from a vessel. It holds place, time, counts, fish below the minimum size and a table of lengths for each kind, packed bit by bit. If it does not fit, length classes widen from 1 cm to 2, 5 or 10.
The last 12 bytes are an HMAC-SHA256 tag. Each message also carries a number and part of the tag of the one before, so a changed message is refused and a lost one leaves a visible gap.

The gateway keeps eight messages and tries again with longer waits when the satellite does not answer. It was run on QEMU's `netduino2`, with a pretend modem, never on a real board.

## 9. Business case
Costs of equipment, data and review come from WWF, *Remote Electronic Monitoring in UK Fisheries Management* (2017). The page first reproduces that study's cost for each vessel and year, then changes only what a network could change. The share of fish a person must still look at is the one measured here. Everything that is a guess is in its own box.

## Sources
- S. H. Bengtson and others, *AutoFish: Dataset and Benchmark for Fine-grained Analysis of Fish*, 2025, arXiv 2501.03767. Photos CC BY 4.0, changed here: cut, joined into belts and shrunk.
- WWF 2017, as above. Minimum sizes: gov.uk, read in December 2026.
- MobileNetV2 start weights: torchvision, trained on ImageNet.
