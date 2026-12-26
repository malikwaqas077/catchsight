/** Runs the network and catch.c away from the page, on the visitor's own device. No picture leaves it. */
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from './catch.wasm?url'
import { Core, H, W } from './core'

export type Ask =
  | { do: 'load'; base: string; model: string; reference: number }
  | { do: 'look'; picture: ImageBitmap; moved?: number; limits?: { light: number; blind: number } }
  | { do: 'start'; pxPerCm: number; minimum: number[]; margin: number }
  | { do: 'end' }

let session: ort.InferenceSession, core: Core, reference = 1
const mid = new OffscreenCanvas(616, 514), small = new OffscreenCanvas(W, H)

function shrink(p: ImageBitmap) {
  const a = mid.getContext('2d')!, b = small.getContext('2d', { willReadFrequently: true })!
  a.imageSmoothingQuality = b.imageSmoothingQuality = 'high'
  a.drawImage(p, 0, 0, 616, 514); b.drawImage(mid, 0, 0, W, H); p.close()
  const d = b.getImageData(0, 0, W, H).data, rgb = new Uint8Array(W * H * 3)
  for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2] }
  return rgb
}

async function answer(a: Ask) {
  if (a.do === 'load') {
    ort.env.wasm.wasmPaths = new URL('ort/', a.base).href
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
    const [model, wasm] = await Promise.all([fetch(new URL(`api/model/${a.model}`, a.base)), fetch(wasmUrl)])
    if (!model.ok || !wasm.ok) throw new Error('The network could not be loaded.')
    core ??= await Core.load(await wasm.arrayBuffer())
    session = await ort.InferenceSession.create(new Uint8Array(await model.arrayBuffer()), { executionProviders: ['wasm'] })
    reference = a.reference
    return { threads: ort.env.wasm.numThreads }
  }
  if (a.do === 'start') { core.start(a.pxPerCm, a.minimum, a.margin); return {} }
  if (a.do === 'end') return { caught: core.end() }
  const rgb = shrink(a.picture), t = performance.now()
  const r = await session.run({ rgb: new ort.Tensor('uint8', rgb, [1, H, W, 3]) }), ms = performance.now() - t
  const out = Object.fromEntries(['kind', 'middle', 'offset', 'length'].map((k) => [k, r[k].data as Float32Array])) as Record<'kind' | 'middle' | 'offset' | 'length', Float32Array>
  const seen = core.decode(out, rgb, reference), good = !a.limits || (seen.health.light > a.limits.light && seen.health.blind < a.limits.blind)
  return { ...seen, ms, good, caught: a.moved === undefined ? [] : core.step(seen.fish.length, a.moved, good) }
}

let queue: Promise<unknown> = Promise.resolve()
self.onmessage = (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data
  queue = queue.then(() => answer(ask)).then((ok) => self.postMessage({ id, ok }), (err) => self.postMessage({ id, error: err instanceof Error ? err.message : String(err) }))
}
