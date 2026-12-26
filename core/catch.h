/* CatchSight core: the parts that must give the same answer everywhere. No libraries, no memory allocation.
   Built for the camera computer (ARM64), the gateway (STM32, Cortex-M3), the browser (WebAssembly) and the shore server. */
#ifndef CATCH_H
#define CATCH_H
#include <stdint.h>

#define CS_W 384                /* network input */
#define CS_H 320
#define CS_GW 96                /* network output, one cell is 4 x 4 pixels */
#define CS_GH 80
#define CS_KINDS 6              /* horse mackerel, whiting, haddock, cod, hake, other */
#define CS_FISH 64              /* most fish in one picture */
#define CS_BINS 128             /* one length class for each centimetre */
#define CS_MESSAGE 340          /* most bytes in one Iridium short burst message from a vessel */
#define CS_HEAD 28
#define CS_TAG 12

/* ---- from network output to fish ---- */
typedef struct { int32_t kind; float score, x, y, length, share; int32_t cells, edge; } cs_fish;      /* pixels of the input picture */
/* edge: 1 top, 2 bottom, 4 side. share: part of the cells that agree on the kind. */
int cs_decode(const float *kind, const float *middle, const float *offset, const float *length, uint8_t *label, cs_fish *out);

/* ---- is the picture good enough? ---- */
typedef struct { float light, detail, blind; int32_t tiles; } cs_health;
/* Looks at the empty belt only. detail: how much of its known pattern is left. blind: part of the belt where it is lost. */
void cs_check(const uint8_t *rgb, const uint8_t *label, float reference, cs_health *out);

/* ---- count each fish once ---- */
typedef struct { int32_t used, id, seen, missed, whole; float x, y, votes[CS_KINDS], length, weight, score, way; } cs_track;     /* way: belt travel while seen */
typedef struct { int32_t id, kind, mm, seen, reason, share; } cs_catch;      /* share: per cent of the votes */
/* reason to ask a person: 1 kind unsure, 2 too close to the minimum size, 4 seen too briefly, 8 picture not good */
typedef struct { cs_track t[CS_FISH]; int32_t next; float px_per_cm; int32_t minimum_mm[CS_KINDS], margin_mm; } cs_belt;
void cs_belt_start(cs_belt *b, float px_per_cm, int32_t margin_mm, const int32_t *minimum_mm);
/* moved: belt travel in pixels since the last picture, from the belt's encoder. Fish leave at the bottom. */
int cs_belt_step(cs_belt *b, const cs_fish *f, int n, float moved, int good, cs_catch *out);
int cs_belt_end(cs_belt *b, cs_catch *out);

/* ---- the haul report ---- */
typedef struct {
    uint32_t vessel, start;     /* start: seconds since 1970 */
    int32_t lat, lon;           /* 1/10000 degree */
    uint16_t sequence, haul, minutes, good;         /* good: per cent of pictures that passed the check */
    uint16_t fish, review, bin_cm;
    uint16_t count[CS_KINDS], below[CS_KINDS], close[CS_KINDS];
    uint16_t bins[CS_KINDS][CS_BINS];
} cs_haul;
void cs_haul_add(cs_haul *h, const cs_catch *c, const int32_t *minimum_mm, int32_t margin_mm);
/* Gives the number of bytes, or 0 if it cannot fit. Widens the length classes from 1 to 2, 5 or 10 cm if it must. last: tag of the message before. */
int cs_pack(const cs_haul *h, const uint8_t *key, int key_len, const uint8_t *last, uint8_t *out);
enum { CS_OK = 0, CS_SHORT = 1, CS_VERSION = 2, CS_FORGED = 3, CS_BROKEN = 4 };
int cs_unpack(const uint8_t *in, int n, const uint8_t *key, int key_len, cs_haul *h, uint8_t *last);
void cs_sha256(const uint8_t *in, uint32_t n, uint8_t *out);
void cs_hmac(const uint8_t *key, int key_len, const uint8_t *in, uint32_t n, uint8_t *out);

/* ---- the wire from the camera to the gateway ---- */
/* Frame: 0x7E, length, type, body, CRC-16. */
enum { CS_HAUL_START = 1, CS_ONE_FISH = 2, CS_HAUL_END = 3 };
uint16_t cs_crc16(const uint8_t *in, int n);
int cs_frame(int type, const uint8_t *body, int n, uint8_t *out);
typedef struct { int32_t at, need; uint32_t bad; uint8_t b[72]; } cs_reader;
int cs_read(cs_reader *r, uint8_t byte);            /* gives the type when a good frame is complete; the body starts at b[2] */

/* ---- keep messages until the satellite has taken them ---- */
#define CS_SLOTS 8
typedef struct { uint8_t data[CS_SLOTS][CS_MESSAGE]; uint16_t size[CS_SLOTS]; int32_t head, count, lost; uint32_t wait, due; } cs_outbox;
void cs_outbox_add(cs_outbox *o, const uint8_t *m, int n);
int cs_outbox_due(const cs_outbox *o, uint32_t now, const uint8_t **m);
void cs_outbox_result(cs_outbox *o, uint32_t now, int sent);
#endif
