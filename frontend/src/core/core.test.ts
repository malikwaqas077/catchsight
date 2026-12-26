import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { type Catch, Core } from './core'

const load = () => { const b = readFileSync('src/core/catch.wasm'); return Core.load(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) }
const fish = (n: number): Catch[] => Array.from({ length: n }, (_, i) => ({ id: i, kind: i % 6, mm: 250 + 5 * (i % 40), seen: 5, share: 95, reason: 0 }))
const head = { vessel: 5, start: 1798200001, lat: 55.0123, lon: -1.4321, sequence: 1, haul: 1, minutes: 90, good: 98 }
const MIN = [150, 270, 300, 350, 270, 0], KEY = 'catchsight-demo-key-not-a-secret'

test('the browser packs the same bytes as the server and the chip', async () => {
  // made by backend/tests/test_api.py: report(1)
  const want = readFileSync('src/core/message.hex', 'utf8').trim()
  const m = (await load()).pack(head, fish(30), MIN, 10, KEY, new Uint8Array(4))
  expect(Buffer.from(m).toString('hex')).toBe(want)
})
test('a haul of any size fits in one message', async () => {
  const c = await load()
  for (const n of [0, 1, 94, 3000]) expect(c.pack(head, fish(n), MIN, 10, KEY, new Uint8Array(4)).length).toBeLessThanOrEqual(340)
})
