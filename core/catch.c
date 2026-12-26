#include "catch.h"

static void copy(void *a, const void *b, uint32_t n) { uint8_t *p = a; const uint8_t *q = b; while (n--) *p++ = *q++; }
static void zero(void *a, uint32_t n) { volatile uint8_t *p = a; while (n--) *p++ = 0; }

/* ================= network output to fish ================= */
#define CELLS (CS_GW * CS_GH)
#ifndef PEAK
#define PEAK (-0.85f)           /* logit of 0.3; train/calibrate.py compares others on the validation groups */
#endif
#define NEAR 2                  /* a middle must be the highest within this many cells */
#define REACH 14.0f             /* cells: a cell that points further than this from every middle belongs to none */
#define SMALL 24                /* cells: less than this is not a fish */
#define OFFSET 8.0f             /* raw offset 1.0 is 32 pixels, or 8 cells */
#define LENGTH 100.0f           /* raw length 1.0 is 100 pixels */

int cs_decode(const float *kind, const float *middle, const float *offset, const float *length, uint8_t *label, cs_fish *out) {
    float px[CS_FISH], py[CS_FISH], ps[CS_FISH];
    float votes[CS_FISH][CS_KINDS], sum[CS_FISH], sx[CS_FISH], sy[CS_FISH];
    int n = 0;
    for (int y = 0; y < CS_GH; y++) for (int x = 0; x < CS_GW; x++) {
        const float v = middle[y * CS_GW + x];
        if (v < PEAK) continue;
        int top = 1;
        for (int j = y - NEAR; top && j <= y + NEAR; j++) for (int i = x - NEAR; i <= x + NEAR; i++) {
            if (j < 0 || i < 0 || j >= CS_GH || i >= CS_GW || (i == x && j == y)) continue;
            const float u = middle[j * CS_GW + i];
            if (u > v || (u == v && (j < y || (j == y && i < x)))) { top = 0; break; }
        }
        if (!top) continue;
        int at = n;
        if (n < CS_FISH) n++;
        else {                                                          /* full: replace the weakest if this one is stronger */
            at = 0;
            for (int i = 1; i < n; i++) if (ps[i] < ps[at]) at = i;
            if (ps[at] >= v) continue;
        }
        px[at] = (float)x; py[at] = (float)y; ps[at] = v;
    }
    zero(votes, sizeof votes); zero(sum, sizeof sum); zero(sx, sizeof sx); zero(sy, sizeof sy);
    for (int i = 0; i < CS_FISH; i++) { out[i].cells = 0; out[i].edge = 0; }
    for (int y = 0; y < CS_GH; y++) for (int x = 0; x < CS_GW; x++) {
        const int c = y * CS_GW + x;
        int best = 0, fish = 1;
        for (int k = 1; k <= CS_KINDS; k++) {
            if (kind[k * CELLS + c] > kind[best * CELLS + c]) best = k;
            if (kind[k * CELLS + c] > kind[fish * CELLS + c]) fish = k;
        }
        label[c] = 0;
        if (best == 0) continue;
        const float tx = (float)x + offset[c] * OFFSET, ty = (float)y + offset[CELLS + c] * OFFSET;
        float d = REACH * REACH;
        int who = -1;
        for (int i = 0; i < n; i++) {
            const float dx = px[i] - tx, dy = py[i] - ty, e = dx * dx + dy * dy;
            if (e < d) { d = e; who = i; }
        }
        if (who < 0) continue;
        label[c] = (uint8_t)(who + 1);
        votes[who][fish - 1] += 1.0f; sum[who] += length[c]; sx[who] += (float)x; sy[who] += (float)y;
        out[who].cells++;
        out[who].edge |= (y == 0 ? 1 : 0) | (y == CS_GH - 1 ? 2 : 0) | (x == 0 || x == CS_GW - 1 ? 4 : 0);
    }
    uint8_t to[CS_FISH + 1];
    int m = 0;
    to[0] = 0;
    for (int i = 0; i < n; i++) {
        const int cells = out[i].cells, edge = out[i].edge;
        to[i + 1] = 0;
        if (cells < SMALL) continue;
        int k = 0;
        for (int j = 1; j < CS_KINDS; j++) if (votes[i][j] > votes[i][k]) k = j;
        out[m].kind = k; out[m].score = ps[i]; out[m].cells = cells; out[m].edge = edge;
        out[m].x = (sx[i] / (float)cells + 0.5f) * 4; out[m].y = (sy[i] / (float)cells + 0.5f) * 4;
        out[m].length = sum[i] / (float)cells * LENGTH; out[m].share = votes[i][k] / (float)cells;
        to[i + 1] = (uint8_t)++m;
    }
    for (int c = 0; c < CELLS; c++) label[c] = to[label[c]];
    return m;
}

/* ================= picture check ================= */
#define TILE 32
void cs_check(const uint8_t *rgb, const uint8_t *label, float reference, cs_health *out) {
    float light = 0, detail = 0;
    int tiles = 0, blind = 0;
    for (int ty = 0; ty < CS_H / TILE; ty++) for (int tx = 0; tx < CS_W / TILE; tx++) {
        int covered = 0;
        for (int j = 0; j < TILE / 4; j++) for (int i = 0; i < TILE / 4; i++) covered += label[(ty * TILE / 4 + j) * CS_GW + tx * TILE / 4 + i] != 0;
        if (covered > TILE * TILE / 16 / 4) continue;                   /* mostly fish: says nothing about the lens */
        int32_t sum = 0, edge = 0, n = 0;
        for (int y = ty * TILE + 2; y < (ty + 1) * TILE - 2; y++) for (int x = tx * TILE; x < (tx + 1) * TILE; x++) {
            if (label[(y / 4) * CS_GW + x / 4]) continue;
            const uint8_t *p = rgb + 3 * (y * CS_W + x);
            const int32_t v = p[1], a = p[1 - 6 * CS_W], b = p[1 + 6 * CS_W], c = p[1 - 3 * CS_W], d = p[1 + 3 * CS_W];
            const int32_t e = 2 * v + c + d - 2 * a - 2 * b;            /* the slats of the belt run across, so look down it */
            sum += v; edge += e < 0 ? -e : e; n++;
        }
        if (n < TILE * TILE / 2) continue;
        const float l = (float)sum / (float)n, r = (float)edge / (float)n / (l + 8.0f) / reference;
        light += l; detail += r; tiles++;
        blind += r < 0.45f;
    }
    out->tiles = tiles;
    out->light = tiles ? light / (float)tiles : 0; out->detail = tiles ? detail / (float)tiles : 1; out->blind = tiles ? (float)blind / (float)tiles : 0;
}

/* ================= counting ================= */
#ifndef WAY
#define WAY 0.65f              /* a fish must be seen along this part of the picture. Chosen on the validation groups: less counts ghosts between piled fish */
#endif
void cs_belt_start(cs_belt *b, float px_per_cm, int32_t margin_mm, const int32_t *minimum_mm) {
    zero(b, sizeof *b);
    b->next = 1; b->px_per_cm = px_per_cm; b->margin_mm = margin_mm;
    for (int i = 0; i < CS_KINDS; i++) b->minimum_mm[i] = minimum_mm[i];
}

static int finish(cs_belt *b, cs_track *t, cs_catch *c) {
    t->used = 0;
    if (t->seen < 2 || t->way < WAY * CS_H) return 0;                   /* the network sometimes sees one fish too many where fish cross, but not for long */
    int k = 0;
    float all = 0;
    for (int i = 0; i < CS_KINDS; i++) { all += t->votes[i]; if (t->votes[i] > t->votes[k]) k = i; }
    c->id = t->id; c->kind = k; c->seen = t->seen; c->share = (int32_t)(t->votes[k] / all * 100 + 0.5f);
    c->mm = (int32_t)(t->length / t->weight / b->px_per_cm * 10 + 0.5f);
    const int32_t gap = c->mm - b->minimum_mm[k];
    c->reason = (c->share < 70 ? 1 : 0) | (b->minimum_mm[k] && gap > -b->margin_mm && gap < b->margin_mm ? 2 : 0) | (t->whole < 2 ? 4 : 0);
    return 1;
}

int cs_belt_step(cs_belt *b, const cs_fish *f, int n, float moved, int good, cs_catch *out) {
    int done = 0;
    uint8_t taken[CS_FISH];
    zero(taken, sizeof taken);
    for (int i = 0; i < CS_FISH; i++) if (b->t[i].used) { b->t[i].y += moved; b->t[i].missed++; }
    for (;;) {                                                          /* closest pair first */
        float best = 26.0f * 26.0f;
        int bi = -1, bj = -1;
        for (int i = 0; i < CS_FISH; i++) if (b->t[i].used && b->t[i].missed) for (int j = 0; j < n; j++) if (!taken[j]) {
            const float dx = b->t[i].x - f[j].x, dy = b->t[i].y - f[j].y, r = f[j].length / b->t[i].length * b->t[i].weight;
            float d = dx * dx + dy * dy;
            if (r < 0.7f || r > 1.43f) d *= 4;                          /* a very different length is probably another fish */
            if (d < best) { best = d; bi = i; bj = j; }
        }
        if (bi < 0) break;
        cs_track *t = &b->t[bi];
        const cs_fish *g = &f[bj];
        const float w = (g->edge & 3 ? 0.05f : 1.0f) * (good ? 1.0f : 0.2f);
        taken[bj] = 1; t->missed = 0; t->seen++; t->way += moved; t->whole += !(g->edge & 3); t->x = g->x; t->y = g->y;
        t->votes[g->kind] += w * g->share; t->length += w * g->length; t->weight += w;
        if (g->score > t->score) t->score = g->score;
    }
    for (int j = 0; j < n; j++) if (!taken[j]) for (int i = 0; i < CS_FISH; i++) if (!b->t[i].used) {
        cs_track *t = &b->t[i];
        const float w = (f[j].edge & 3 ? 0.05f : 1.0f) * (good ? 1.0f : 0.2f);
        zero(t, sizeof *t);
        t->used = 1; t->id = b->next++; t->seen = 1; t->way = moved; t->whole = !(f[j].edge & 3); t->x = f[j].x; t->y = f[j].y; t->score = f[j].score;
        t->votes[f[j].kind] = w * f[j].share; t->length = w * f[j].length; t->weight = w;
        break;
    }
    for (int i = 0; i < CS_FISH; i++) if (b->t[i].used && b->t[i].missed && (b->t[i].y > CS_H - 8 || b->t[i].missed > 3)) done += finish(b, &b->t[i], &out[done]);
    return done;
}

int cs_belt_end(cs_belt *b, cs_catch *out) {
    int done = 0;
    for (int i = 0; i < CS_FISH; i++) if (b->t[i].used) done += finish(b, &b->t[i], &out[done]);
    return done;
}

static void more(uint16_t *v) { if (*v < 65535) ++*v; }                 /* stop at the top instead of starting again from 0 */
void cs_haul_add(cs_haul *h, const cs_catch *c, const int32_t *minimum_mm, int32_t margin_mm) {
    const int k = c->kind;
    int cm = c->mm / 10;
    if (k < 0 || k >= CS_KINDS) return;
    if (cm < 0) cm = 0;
    if (cm >= CS_BINS) cm = CS_BINS - 1;
    more(&h->fish); more(&h->count[k]); more(&h->bins[k][cm]);
    if (c->reason) more(&h->review);
    if (minimum_mm[k]) {
        const int32_t gap = c->mm - minimum_mm[k];
        if (gap <= -margin_mm) more(&h->below[k]);
        else if (gap < margin_mm) more(&h->close[k]);
    }
}

/* ================= SHA-256 and HMAC (FIPS 180-4, RFC 2104) ================= */
static const uint32_t K[64] = {
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
typedef struct { uint32_t h[8], n; uint8_t b[64]; } sha;
#define R(x, n) ((x) >> (n) | (x) << (32 - (n)))
static void block(sha *s) {
    uint32_t w[64], v[8];
    for (int i = 0; i < 16; i++) w[i] = (uint32_t)s->b[4*i] << 24 | (uint32_t)s->b[4*i+1] << 16 | (uint32_t)s->b[4*i+2] << 8 | s->b[4*i+3];
    for (int i = 16; i < 64; i++) w[i] = w[i-16] + w[i-7] + (R(w[i-15], 7) ^ R(w[i-15], 18) ^ w[i-15] >> 3) + (R(w[i-2], 17) ^ R(w[i-2], 19) ^ w[i-2] >> 10);
    for (int i = 0; i < 8; i++) v[i] = s->h[i];
    for (int i = 0; i < 64; i++) {
        const uint32_t a = v[7] + (R(v[4], 6) ^ R(v[4], 11) ^ R(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i];
        const uint32_t c = (R(v[0], 2) ^ R(v[0], 13) ^ R(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]));
        v[7] = v[6]; v[6] = v[5]; v[5] = v[4]; v[4] = v[3] + a; v[3] = v[2]; v[2] = v[1]; v[1] = v[0]; v[0] = a + c;
    }
    for (int i = 0; i < 8; i++) s->h[i] += v[i];
}
static void sha_start(sha *s) {
    static const uint32_t h[8] = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
    for (int i = 0; i < 8; i++) s->h[i] = h[i];
    s->n = 0;
}
static void sha_add(sha *s, const uint8_t *in, uint32_t n) { while (n--) { s->b[s->n++ & 63] = *in++; if (!(s->n & 63)) block(s); } }
static void sha_end(sha *s, uint8_t *out) {
    const uint32_t bits = s->n * 8;
    const uint8_t one = 0x80, none = 0;
    sha_add(s, &one, 1);
    while ((s->n & 63) != 56) sha_add(s, &none, 1);
    for (int i = 0; i < 4; i++) sha_add(s, &none, 1);                    /* the length has 8 bytes, the top 4 are never needed here */
    const uint8_t l[4] = {(uint8_t)(bits >> 24), (uint8_t)(bits >> 16), (uint8_t)(bits >> 8), (uint8_t)bits};
    sha_add(s, l, 4);
    for (int i = 0; i < 32; i++) out[i] = (uint8_t)(s->h[i / 4] >> (24 - 8 * (i % 4)));
}
void cs_sha256(const uint8_t *in, uint32_t n, uint8_t *out) { sha s; sha_start(&s); sha_add(&s, in, n); sha_end(&s, out); }
void cs_hmac(const uint8_t *key, int key_len, const uint8_t *in, uint32_t n, uint8_t *out) {
    uint8_t k[64], t[32];
    sha s;
    zero(k, 64);
    if (key_len > 64) cs_sha256(key, (uint32_t)key_len, k); else copy(k, key, (uint32_t)key_len);
    for (int i = 0; i < 64; i++) k[i] ^= 0x36;
    sha_start(&s); sha_add(&s, k, 64); sha_add(&s, in, n); sha_end(&s, t);
    for (int i = 0; i < 64; i++) k[i] ^= 0x36 ^ 0x5c;
    sha_start(&s); sha_add(&s, k, 64); sha_add(&s, t, 32); sha_end(&s, out);
}

/* ================= message ================= */
typedef struct { uint8_t *b; int n, max; } writer;
static void put(writer *w, uint32_t v, int bytes) { while (bytes--) { if (w->n < w->max) w->b[w->n] = (uint8_t)v; w->n++; v >>= 8; } }
static void put_var(writer *w, uint32_t v) { while (v > 127) { put(w, v | 128, 1); v >>= 7; } put(w, v, 1); }

int cs_pack(const cs_haul *h, const uint8_t *key, int key_len, const uint8_t *last, uint8_t *out) {
    static const uint8_t width[4] = {1, 2, 5, 10};
    for (int t = 0; t < 4; t++) {
        const int bin = width[t];
        writer w = {out, 0, CS_MESSAGE - CS_TAG};
        int kinds = 0;
        for (int k = 0; k < CS_KINDS; k++) kinds += h->count[k] > 0;
        put(&w, 1, 1); put(&w, h->vessel, 4); put(&w, h->sequence, 2); put(&w, h->haul, 2); put(&w, h->start, 4); put(&w, h->minutes, 2);
        put(&w, (uint32_t)h->lat, 3); put(&w, (uint32_t)h->lon, 3); put(&w, h->good, 1); put(&w, h->fish, 2); put(&w, h->review, 2);
        put(&w, (uint32_t)bin, 1); put(&w, (uint32_t)kinds, 1);
        for (int k = 0; k < CS_KINDS; k++) if (h->count[k]) {
            uint32_t first = 0, end = 0;
            for (uint32_t i = 0; i < CS_BINS; i++) if (h->bins[k][i]) { if (!end) first = i / (uint32_t)bin; end = i / (uint32_t)bin + 1; }
            put(&w, (uint32_t)k, 1); put_var(&w, h->count[k]); put_var(&w, h->below[k]); put_var(&w, h->close[k]); put(&w, first, 1); put(&w, end - first, 1);
            for (uint32_t i = first; i < end; i++) {
                uint32_t v = 0;
                for (uint32_t j = i * (uint32_t)bin; j < (i + 1) * (uint32_t)bin && j < CS_BINS; j++) v += h->bins[k][j];
                put_var(&w, v);
            }
        }
        for (int i = 0; i < 4; i++) put(&w, last ? last[i] : 0, 1);
        if (w.n > w.max) continue;
        uint8_t tag[32];
        cs_hmac(key, key_len, out, (uint32_t)w.n, tag);
        copy(out + w.n, tag, CS_TAG);
        return w.n + CS_TAG;
    }
    return 0;
}

typedef struct { const uint8_t *b; int n, max, bad; } reader;
static uint32_t get(reader *r, int bytes) { uint32_t v = 0; for (int i = 0; i < bytes; i++) { if (r->n >= r->max) { r->bad = 1; return 0; } v |= (uint32_t)r->b[r->n++] << (8 * i); } return v; }
static uint32_t get_var(reader *r) { uint32_t v = 0; for (int i = 0; i < 21; i += 7) { const uint32_t b = get(r, 1); v |= (b & 127) << i; if (!(b & 128)) return v; } r->bad = 1; return 0; }
static int32_t get24(reader *r) { const uint32_t v = get(r, 3); return (int32_t)(v & 0x800000 ? v | 0xFF000000u : v); }

int cs_unpack(const uint8_t *in, int n, const uint8_t *key, int key_len, cs_haul *h, uint8_t *last) {
    if (n < CS_HEAD + 4 + CS_TAG || n > CS_MESSAGE) return CS_SHORT;
    if (in[0] != 1) return CS_VERSION;
    uint8_t tag[32], wrong = 0;
    cs_hmac(key, key_len, in, (uint32_t)(n - CS_TAG), tag);
    for (int i = 0; i < CS_TAG; i++) wrong |= tag[i] ^ in[n - CS_TAG + i];              /* same time whether right or wrong */
    if (wrong) return CS_FORGED;
    reader r = {in, 1, n - CS_TAG - 4, 0};
    zero(h, sizeof *h);
    h->vessel = get(&r, 4); h->sequence = (uint16_t)get(&r, 2); h->haul = (uint16_t)get(&r, 2); h->start = get(&r, 4); h->minutes = (uint16_t)get(&r, 2);
    h->lat = get24(&r); h->lon = get24(&r); h->good = (uint16_t)get(&r, 1); h->fish = (uint16_t)get(&r, 2); h->review = (uint16_t)get(&r, 2);
    h->bin_cm = (uint16_t)get(&r, 1);
    const uint32_t kinds = get(&r, 1);
    if (kinds > CS_KINDS || !h->bin_cm) return CS_BROKEN;
    for (uint32_t i = 0; i < kinds; i++) {
        const uint32_t k = get(&r, 1);
        if (k >= CS_KINDS) return CS_BROKEN;
        h->count[k] = (uint16_t)get_var(&r); h->below[k] = (uint16_t)get_var(&r); h->close[k] = (uint16_t)get_var(&r);
        const uint32_t first = get(&r, 1), len = get(&r, 1);
        for (uint32_t j = 0; j < len; j++) {
            const uint32_t v = get_var(&r), at = (first + j) * h->bin_cm;
            if (at >= CS_BINS) return CS_BROKEN;
            h->bins[k][at] = (uint16_t)v;
        }
    }
    if (r.bad || r.n != r.max) return CS_BROKEN;
    if (last) copy(last, in + r.n, 4);
    return CS_OK;
}

/* ================= wire ================= */
uint16_t cs_crc16(const uint8_t *in, int n) {                           /* CRC-16/CCITT-FALSE */
    uint16_t c = 0xFFFF;
    while (n--) { c ^= (uint16_t)(*in++ << 8); for (int i = 0; i < 8; i++) c = (uint16_t)(c & 0x8000 ? c << 1 ^ 0x1021 : c << 1); }
    return c;
}
int cs_frame(int type, const uint8_t *body, int n, uint8_t *out) {
    if (n > 64) return 0;
    out[0] = 0x7E; out[1] = (uint8_t)n; out[2] = (uint8_t)type;
    copy(out + 3, body, (uint32_t)n);
    const uint16_t c = cs_crc16(out + 1, n + 2);
    out[n + 3] = (uint8_t)(c >> 8); out[n + 4] = (uint8_t)c;
    return n + 5;
}
int cs_read(cs_reader *r, uint8_t byte) {
    if (r->at == 0) { if (byte == 0x7E) r->at = 1; return 0; }
    if (r->at == 1) { if (byte > 64) { r->at = 0; r->bad++; return 0; } r->need = byte + 4; }
    r->b[r->at++ - 1] = byte;
    if (r->at - 1 < r->need) return 0;
    r->at = 0;
    const int n = r->b[0];
    if (cs_crc16(r->b, n + 2) != (uint16_t)(r->b[n + 2] << 8 | r->b[n + 3])) { r->bad++; return 0; }
    return r->b[1];
}

/* ================= outbox ================= */
void cs_outbox_add(cs_outbox *o, const uint8_t *m, int n) {
    if (o->count == CS_SLOTS) { o->head = (o->head + 1) % CS_SLOTS; o->count--; o->lost++; }           /* the shore sees the gap in the sequence */
    const int at = (o->head + o->count++) % CS_SLOTS;
    copy(o->data[at], m, (uint32_t)n);
    o->size[at] = (uint16_t)n;
}
int cs_outbox_due(const cs_outbox *o, uint32_t now, const uint8_t **m) {
    if (!o->count || (int32_t)(now - o->due) < 0) return 0;
    *m = o->data[o->head];
    return o->size[o->head];
}
void cs_outbox_result(cs_outbox *o, uint32_t now, int sent) {
    if (sent) { if (o->count) { o->head = (o->head + 1) % CS_SLOTS; o->count--; } o->wait = 0; o->due = now; return; }
    o->wait = o->wait ? (o->wait < 640 ? o->wait * 2 : 1280) : 20;      /* seconds: 20, 40, 80 ... about 21 minutes */
    o->due = now + o->wait;
}
