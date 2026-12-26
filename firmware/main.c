/* CatchSight gateway: runs on a small microcontroller next to the satellite modem (STM32F205, Cortex-M3).
   USART1: fish records from the camera computer. USART2: Iridium 9602/9603 modem, AT commands. USART3: log.
   Tested on an emulated STM32 (QEMU, netduino2). It has not run on a real board. */
#include "../core/catch.h"

#define REG(a) (*(volatile uint32_t *)(a))
#define SR 0x00
#define DR 0x04
#define BRR 0x08
#define CR1 0x0C
#define CAMERA 0x40011000u
#define MODEM 0x40004400u
#define LOG 0x40004800u
#define RCC 0x40023800u
#define GPIOA 0x40020000u
#define GPIOB 0x40020400u
#define WATCHDOG 0x40003000u
#ifndef SECOND
#define SECOND 1000u            /* clock ticks of 1 ms. The emulator test uses fewer, so that waits are short. */
#endif

static volatile uint32_t now;
typedef struct { volatile uint16_t in, out; volatile uint32_t lost; volatile uint8_t b[1024]; } ring;
static ring from_camera, from_modem;
static cs_reader wire;
static cs_haul haul;
static cs_outbox outbox;
static uint16_t sequence;
static uint8_t last_tag[4], message[CS_MESSAGE];
static int open_haul;
static int32_t minimum[CS_KINDS];
static int32_t margin;
/* On a product this key is written once in the factory, into protected memory. This one is for the demo only. */
static const uint8_t key[] = "catchsight-demo-key-not-a-secret";

static void receive(uint32_t port, ring *r) {
    if (!(REG(port + SR) & 0x28)) return;
    const uint8_t v = (uint8_t)REG(port + DR);
    const uint16_t next = (uint16_t)((r->in + 1) % sizeof r->b);
    if (next == r->out) { r->lost++; return; }
    r->b[r->in] = v; r->in = next;
}
void on_camera(void) { receive(CAMERA, &from_camera); }
void on_modem(void) { receive(MODEM, &from_modem); }
void on_tick(void) { now++; }
static int take(ring *r) { if (r->in == r->out) return -1; const int v = r->b[r->out]; r->out = (uint16_t)((r->out + 1) % sizeof r->b); return v; }
static void send(uint32_t port, uint8_t v) { while (!(REG(port + SR) & 0x80)) {} REG(port + DR) = v; }
static void text(uint32_t port, const char *s) { while (*s) send(port, (uint8_t)*s++); }
static void number(uint32_t port, uint32_t v) { char b[11]; int n = 10; b[10] = 0; do b[--n] = (char)('0' + v % 10); while (v /= 10); text(port, b + n); }
static void say(const char *s, uint32_t v) { text(LOG, s); number(LOG, v); text(LOG, "\n"); }

static uint32_t u16(const uint8_t *p) { return (uint32_t)p[0] | (uint32_t)p[1] << 8; }
static uint32_t u32(const uint8_t *p) { return u16(p) | u16(p + 2) << 16; }

static void close_haul(uint32_t minutes, uint32_t good) {
    haul.minutes = (uint16_t)minutes; haul.good = (uint16_t)good; haul.sequence = ++sequence;
    const int n = cs_pack(&haul, key, sizeof key - 1, last_tag, message);
    open_haul = 0;
    if (!n) { say("haul does not fit, fish ", haul.fish); return; }
    for (int i = 0; i < 4; i++) last_tag[i] = message[n - CS_TAG + i];
    cs_outbox_add(&outbox, message, n);
    say("haul packed, bytes ", (uint32_t)n);
}

static void camera(void) {
    int v;
    while ((v = take(&from_camera)) >= 0) {
        const uint8_t *b = wire.b + 2;
        const int type = cs_read(&wire, (uint8_t)v), size = wire.b[0];
        if (type == CS_HAUL_START && size == 32) {
            if (open_haul) close_haul(0, 0);                            /* the camera restarted: keep what we have */
            for (uint32_t i = 0; i < sizeof haul; i++) ((uint8_t *)&haul)[i] = 0;
            haul.vessel = u32(b); haul.start = u32(b + 4); haul.lat = (int32_t)u32(b + 8); haul.lon = (int32_t)u32(b + 12); haul.haul = (uint16_t)u16(b + 16);
            margin = (int32_t)u16(b + 18);
            for (int i = 0; i < CS_KINDS; i++) minimum[i] = (int32_t)u16(b + 20 + 2 * i);
            open_haul = 1;
        } else if (type == CS_ONE_FISH && size == 8 && open_haul) {
            const cs_catch c = {(int32_t)u16(b), b[2], (int32_t)u16(b + 3), b[5], b[6], b[7]};
            cs_haul_add(&haul, &c, minimum, margin);
        } else if (type == CS_HAUL_END && size == 3 && open_haul) close_haul(u16(b), b[2]);
    }
}

/* ---- modem: AT+SBDWB loads a message, AT+SBDIX sends it ---- */
enum { IDLE, WAIT_READY, WAIT_LOADED, WAIT_SENT };
static int step;
static uint32_t step_started, tries;
static char line[64];
static int line_n;
static int same(const char *a, const char *b) { while (*b) if (*a++ != *b++) return 0; return 1; }
static void result(int sent) {
    say(sent ? "sent, tries " : "not sent, tries ", ++tries);
    if (sent) tries = 0;
    cs_outbox_result(&outbox, now / SECOND, sent);
    step = IDLE;
}
static void modem(void) {
    const uint8_t *m;
    int v, n;
    if (step == IDLE && (n = cs_outbox_due(&outbox, now / SECOND, &m)) > 0) {
        text(MODEM, "AT+SBDWB="); number(MODEM, (uint32_t)n); text(MODEM, "\r");
        step = WAIT_READY; step_started = now;
    }
    while ((v = take(&from_modem)) >= 0) {
        if (v != '\n' && v != '\r') { if (line_n < 63) line[line_n++] = (char)v; continue; }
        if (!line_n) continue;
        line[line_n] = 0; line_n = 0;
        if (step == WAIT_READY && same(line, "READY")) {
            uint32_t sum = 0;
            n = outbox.size[outbox.head]; m = outbox.data[outbox.head];
            for (int i = 0; i < n; i++) { send(MODEM, m[i]); sum += m[i]; }
            send(MODEM, (uint8_t)(sum >> 8)); send(MODEM, (uint8_t)sum);
            step = WAIT_LOADED;
        } else if (step == WAIT_LOADED && line[0] >= '0' && line[0] <= '3' && !line[1]) {
            if (line[0] != '0') result(0);
            else { text(MODEM, "AT+SBDIX\r"); step = WAIT_SENT; step_started = now; }
        } else if (step == WAIT_SENT && same(line, "+SBDIX:")) {
            int i = 7, status = 0;
            while (line[i] == ' ') i++;
            while (line[i] >= '0' && line[i] <= '9') status = status * 10 + line[i++] - '0';
            result(status <= 4);                                        /* 0 to 4: the network has the message */
        }
    }
    if (step != IDLE && now - step_started > 90 * SECOND) result(0);
}

static void port(uint32_t base, uint32_t clock, uint32_t baud) { REG(base + BRR) = clock / baud; REG(base + CR1) = 0x202C; }
int main(void) {
#ifndef EMULATED                                                        /* QEMU has no clock tree, pins or watchdog, and faults if they are touched */
    REG(RCC + 0x30) |= 3; REG(RCC + 0x40) |= 0x60000; REG(RCC + 0x44) |= 0x10;                  /* clocks: port A and B, USART 2, 3 and 1 */
    REG(GPIOA) |= 2u << 4 | 2u << 6 | 2u << 18 | 2u << 20; REG(GPIOA + 0x20) |= 0x7700; REG(GPIOA + 0x24) |= 0x770;
    REG(GPIOB) |= 2u << 20 | 2u << 22; REG(GPIOB + 0x24) |= 0x7700;
#endif
    port(CAMERA, 16000000, 115200); port(MODEM, 16000000, 19200); port(LOG, 16000000, 115200);
    REG(0xE000E104) = 1u << (37 - 32) | 1u << (38 - 32);                                       /* interrupts for USART 1 and 2 */
#ifdef EMULATED
    REG(0xE000E014) = 1000 - 1; REG(0xE000E018) = 0; REG(0xE000E010) = 3;                      /* QEMU 4.2 hangs on the chip's own clock, so use the slower one */
#else
    REG(0xE000E014) = 16000 - 1; REG(0xE000E018) = 0; REG(0xE000E010) = 7;                     /* 1 ms tick from the 16 MHz clock */
#endif
#ifndef EMULATED
    REG(WATCHDOG) = 0x5555; REG(WATCHDOG + 4) = 4; REG(WATCHDOG) = 0xCCCC;                     /* restart by itself if this loop stops */
#endif
    text(LOG, "gateway ready\n");
    for (;;) {
#ifndef EMULATED
        REG(WATCHDOG) = 0xAAAA;
#endif
        camera(); modem();
    }
}

/* ---- start-up ---- */
extern uint32_t _stack, _data_from, _data, _data_end, _bss, _bss_end;
void reset(void) {
    for (uint32_t *a = &_data_from, *b = &_data; b < &_data_end;) *b++ = *a++;
    for (volatile uint32_t *b = &_bss; b < &_bss_end;) *b++ = 0;
    main();
}
void fault(void) { for (;;) {} }                                        /* the watchdog restarts the board */
__attribute__((section(".vectors"), used)) static void *const vectors[16 + 39] = {
    [0] = &_stack, [1] = reset, [2] = fault, [3] = fault, [4] = fault, [5] = fault, [6] = fault, [15] = on_tick, [16 + 37] = on_camera, [16 + 38] = on_modem };
