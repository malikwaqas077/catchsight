/* The browser's door to catch.c: fixed buffers that JavaScript reads and writes directly. */
#include "catch.h"
#define DOOR(name) __attribute__((export_name(#name)))

static float kind[(CS_KINDS + 1) * CS_GW * CS_GH], middle[CS_GW * CS_GH], offset[2 * CS_GW * CS_GH], length[CS_GW * CS_GH];
static uint8_t rgb[CS_W * CS_H * 3], label[CS_GW * CS_GH], message[CS_MESSAGE], key[64], last[4];
static cs_fish fish[CS_FISH];
static cs_health health;
static cs_belt belt;
static cs_catch caught[CS_FISH];
static cs_haul haul;
static int32_t minimum[CS_KINDS];

DOOR(at) void *at(int what) {
    void *const p[] = {kind, middle, offset, length, rgb, label, fish, &health, caught, &haul, message, key, minimum, last};
    return p[what];
}
DOOR(decode) int decode(float reference) { const int n = cs_decode(kind, middle, offset, length, label, fish); cs_check(rgb, label, reference, &health); return n; }
DOOR(start) void start(float px_per_cm, int margin) { cs_belt_start(&belt, px_per_cm, margin, minimum); }
DOOR(step) int step(int n, float moved, int good) { return cs_belt_step(&belt, fish, n, moved, good, caught); }
DOOR(end) int end(void) { return cs_belt_end(&belt, caught); }
DOOR(pack) int pack(int n, int margin, int key_len) { for (int i = 0; i < n; i++) cs_haul_add(&haul, &caught[i], minimum, margin); return key_len ? cs_pack(&haul, key, key_len, last, message) : 0; }
DOOR(clear) void clear(void) { for (uint32_t i = 0; i < sizeof haul; i++) ((volatile uint8_t *)&haul)[i] = 0; }
