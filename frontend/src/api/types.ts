export interface TrueFish { id: number; kind: number; cm: number; x: number; y: number }
export interface Haul { key: string; name: string; about: string; height: number; length: number; fish: TrueFish[] }
export interface Score { fish: number; found: number; extra: number; kind: number; length_cm: number; bias_cm: number }
export type Scores = Record<'separated' | 'touching' | 'all', Score>
export interface SeaPoint { effect: string; strength: number; found: number; kind: number; length_cm: number; good: number }
export interface Speed { board: string; cores: number; rows: { model: string; threads: number; ms: number; p95: number }[]; rest_ms: number; same_as_pc: string }
export interface HaulTest { key: string; hauls: number; fish: number; counted: number; worst: number; below_true: number; below_said: number; asked: number; kind_error: number }
export interface Results {
  test: { fp32: Scores; int8: Scores; clean: Scores }; kb: { fp32: number; int8: number }; confusion: number[][]
  sea: { sea: SeaPoint[]; clean: SeaPoint[] }; hauls: HaulTest[]; speed: Speed | null; gateway: { flash: number; ram: number }
}
export interface Info {
  version: string; names: string[]; minimum: number[]; margin: number; px_per_cm: number; window: number; message: number; key: string; reference: number
  limits: { light: number; blind: number }; hauls: Haul[]; results: Results
}
export interface HaulReport { vessel: number; start: number; lat: number; lon: number; sequence: number; haul: number; minutes: number; good: number; fish: number; review: number; bin_cm: number; kinds: { kind: number; count: number; below: number; close: number; bins: [number, number][] }[] }
export type Received = { ok: false; why: string } | { ok: true; haul: HaulReport; missing: number; follows: boolean | null }
export interface ServerLook { fish: { kind: number; x: number; y: number; cm: number; share: number; score: number }[]; light: number; blind: number }
