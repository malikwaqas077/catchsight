#!/bin/sh
# ./build.sh            for the board
# ./build.sh emulated   for QEMU, with short waits
# Needs Zig (pip install ziglang) or arm-none-eabi-gcc in $CC.
set -e
cd "$(dirname "$0")"; mkdir -p build
CC=${CC:-python3 -m ziglang cc -target thumb-freestanding-eabi -mcpu=cortex_m3}
# QEMU before 6.0 starts from address 0 only, where the chip shows a second view of its flash: BASE=0x0 ./build.sh emulated
# QEMU 6.0 and later run this timer 15 times faster: SECOND=60
sed "s/0x08000000/${BASE:-0x08000000}/" link.ld > build/link.ld
[ "$1" = emulated ] && FLAGS="-DEMULATED -DSECOND=${SECOND:-5}u" || FLAGS=
$CC -std=c11 -Os -g -Wall -Wextra -ffunction-sections -fdata-sections $FLAGS -nostdlib -Wl,--gc-sections -Wl,-T,build/link.ld \
  main.c ../core/catch.c ${LIBS:-} -o build/gateway${1:+-$1}.elf
python3 size.py build/gateway${1:+-$1}.elf
