/** catch.c in WebAssembly. The camera computer and the gateway run the same file. */
export const W = 384, H = 320, GW = 96, GH = 80, KINDS = 6
export interface Fish { kind: number; score: number; x: number; y: number; length: number; share: number; cells: number; edge: number }
export interface Catch { id: number; kind: number; mm: number; seen: number; reason: number; share: number }
export interface Health { light: number; detail: number; blind: number; tiles: number }
export interface HaulHead { vessel: number; start: number; lat: number; lon: number; sequence: number; haul: number; minutes: number; good: number }

type Exports = { memory: WebAssembly.Memory; at(i: number): number; decode(reference: number): number; start(px: number, margin: number): void; step(n: number, moved: number, good: number): number; end(): number; pack(n: number, margin: number, key: number): number; clear(): void }
const SLOT = { kind: 0, middle: 1, offset: 2, length: 3, rgb: 4, label: 5, fish: 6, health: 7, caught: 8, haul: 9, message: 10, key: 11, minimum: 12, last: 13 }

export class Core {
  private e: Exports
  constructor(e: WebAssembly.Exports) { this.e = e as unknown as Exports }
  static async load(bytes: BufferSource) { return new Core((await WebAssembly.instantiate(bytes, {})).instance.exports) }
  private f32(s: keyof typeof SLOT, n: number) { return new Float32Array(this.e.memory.buffer, this.e.at(SLOT[s]), n) }
  private i32(s: keyof typeof SLOT, n: number) { return new Int32Array(this.e.memory.buffer, this.e.at(SLOT[s]), n) }
  private u8(s: keyof typeof SLOT, n: number) { return new Uint8Array(this.e.memory.buffer, this.e.at(SLOT[s]), n) }

  decode(out: { kind: Float32Array; middle: Float32Array; offset: Float32Array; length: Float32Array }, rgb: Uint8Array, reference: number) {
    for (const k of ['kind', 'middle', 'offset', 'length'] as const) this.f32(k, out[k].length).set(out[k])
    this.u8('rgb', rgb.length).set(rgb)
    const n = this.e.decode(reference), f = this.f32('fish', n * 8), i = this.i32('fish', n * 8), h = this.f32('health', 3)
    const fish: Fish[] = Array.from({ length: n }, (_, a) => ({ kind: i[a * 8], score: f[a * 8 + 1], x: f[a * 8 + 2], y: f[a * 8 + 3], length: f[a * 8 + 4], share: f[a * 8 + 5], cells: i[a * 8 + 6], edge: i[a * 8 + 7] }))
    return { fish, label: this.u8('label', GW * GH).slice(), health: { light: h[0], detail: h[1], blind: h[2], tiles: this.i32('health', 4)[3] } as Health }
  }
  start(pxPerCm: number, minimum: number[], margin: number) { this.i32('minimum', KINDS).set(minimum); this.e.start(pxPerCm, margin) }
  private caught(n: number): Catch[] { const i = this.i32('caught', n * 6); return Array.from({ length: n }, (_, a) => ({ id: i[a * 6], kind: i[a * 6 + 1], mm: i[a * 6 + 2], seen: i[a * 6 + 3], reason: i[a * 6 + 4], share: i[a * 6 + 5] })) }
  /** Uses the fish of the last `decode`. */
  step(n: number, moved: number, good: boolean) { return this.caught(this.e.step(n, moved, good ? 1 : 0)) }
  end() { return this.caught(this.e.end()) }

  pack(head: HaulHead, catches: Catch[], minimum: number[], margin: number, key: string, last: Uint8Array): Uint8Array {
    this.e.clear()
    this.i32('minimum', KINDS).set(minimum)
    const at = this.e.at(SLOT.haul), v = new DataView(this.e.memory.buffer)
    v.setUint32(at, head.vessel, true); v.setUint32(at + 4, head.start, true); v.setInt32(at + 8, Math.round(head.lat * 1e4), true); v.setInt32(at + 12, Math.round(head.lon * 1e4), true)
    v.setUint16(at + 16, head.sequence, true); v.setUint16(at + 18, head.haul, true); v.setUint16(at + 20, head.minutes, true); v.setUint16(at + 22, head.good, true)
    for (let i = 0; i < catches.length; i += 64) {
      const part = catches.slice(i, i + 64), m = this.i32('caught', part.length * 6)
      part.forEach((c, a) => m.set([c.id, c.kind, c.mm, c.seen, c.reason, c.share], a * 6))
      this.e.pack(part.length, margin, 0)
    }
    const k = new TextEncoder().encode(key)
    this.u8('key', 64).set(k); this.u8('last', 4).set(last)
    return this.u8('message', 340).slice(0, this.e.pack(0, margin, k.length))
  }
}
