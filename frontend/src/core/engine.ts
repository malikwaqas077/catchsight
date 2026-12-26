import type { Catch, Fish, Health } from './core'
import type { Ask } from './worker'

export interface Seen { fish: Fish[]; label: Uint8Array; health: Health; ms: number; good: boolean; caught: Catch[] }

/** One worker with one network. Answers come back in the order of the questions. */
export class Engine {
  threads = 1
  private n = 0
  private wait = new Map<number, [(v: never) => void, (e: Error) => void]>()
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  constructor() {
    this.worker.onmessage = (e) => { const w = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (e.data.error) w?.[1](new Error(e.data.error)); else w?.[0](e.data.ok as never) }
    this.worker.onerror = () => { for (const [, no] of this.wait.values()) no(new Error('This browser cannot run the network.')); this.wait.clear() }
  }
  private ask<T>(ask: Ask, move: Transferable[] = []) { return new Promise<T>((yes, no) => { const id = ++this.n; this.wait.set(id, [yes as never, no]); this.worker.postMessage({ id, ask }, move) }) }
  async load(model: string, reference: number) { this.threads = (await this.ask<{ threads: number }>({ do: 'load', base: document.baseURI, model, reference })).threads; return this }
  start(pxPerCm: number, minimum: number[], margin: number) { return this.ask<object>({ do: 'start', pxPerCm, minimum, margin }) }
  look(picture: ImageBitmap, moved?: number, limits?: { light: number; blind: number }) { return this.ask<Seen>({ do: 'look', picture, moved, limits }, [picture]) }
  end() { return this.ask<{ caught: Catch[] }>({ do: 'end' }) }
  close() { this.worker.terminate() }
}
let shared: Promise<Engine> | undefined
/** The 8-bit network, loaded once and kept while the visitor moves between pages. */
export function engine(reference: number) { return (shared ??= new Engine().load('int8', reference).catch((e) => { shared = undefined; throw e })) }
