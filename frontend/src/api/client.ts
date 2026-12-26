import type * as T from './types'

async function send<R>(path: string, body?: unknown): Promise<R> {
  const form = body instanceof FormData
  const r = await fetch(`api/${path}`, body === undefined ? {} : { method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body) })
  if (!r.ok) {
    const d = (await r.json().catch(() => null))?.detail
    throw new Error(typeof d === 'string' ? d : `Request failed (${r.status})`)
  }
  return r.json()
}
export type Sea = Partial<Record<'drops' | 'salt' | 'shake' | 'dark' | 'glare', number>>
export const api = {
  info: () => send<T.Info>('info'),
  shore: (messages: string[]) => send<{ messages: T.Received[] }>('shore', { messages }),
  look: (f: Blob) => { const d = new FormData(); d.append('file', f, 'picture'); return send<T.ServerLook>('look', d) },
  async frame(haul: string, travel: number, sea: Sea = {}) {
    const q = new URLSearchParams({ travel: String(travel) })
    for (const [k, v] of Object.entries(sea)) if (v) q.set(k, String(v))
    const r = await fetch(`api/frame/${haul}?${q}`)
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? 'The camera picture did not arrive.')
    return createImageBitmap(await r.blob())
  },
}
