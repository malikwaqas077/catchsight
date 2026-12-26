#!/bin/sh
# catch.c for the browser. Needs Zig: pip install ziglang==0.17.1
set -e
cd "$(dirname "$0")"
python3 -m ziglang cc -target wasm32-freestanding -Oz -nostdlib -Wall -Wextra -Wl,--no-entry -Wl,--strip-all -o ../frontend/src/core/catch.wasm web.c catch.c
ls -l ../frontend/src/core/catch.wasm
