import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { Info, Received } from '../api/types'
import { Lengths } from '../components/Lengths'
import { Chip, ErrorBox, PageHead, Section, Spinner, Stat } from '../components/ui'
import wasmUrl from '../core/catch.wasm?url'
import { type Catch, Core } from '../core/core'
import { useInfo } from '../lib/hooks'
import { big, COLOURS } from '../lib/kinds'
import { lastHaul } from '../lib/store'

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const FIELDS: [number, number, string][] = [[0, 1, 'version'], [1, 5, 'vessel'], [5, 7, 'message number'], [7, 9, 'haul number'], [9, 13, 'start time'], [13, 15, 'minutes'], [15, 21, 'position'], [21, 22, 'good pictures'], [22, 24, 'number of fish'], [24, 26, 'for a person to check'], [26, 28, 'length classes and kinds']]
const field = (i: number, n: number) => (i >= n - 12 ? 'signature' : i >= n - 16 ? 'link to the message before' : FIELDS.find(([a, b]) => i >= a && i < b)?.[2] ?? 'counts by kind and length')
const TONE: Record<string, string> = { signature: 'bg-brand text-white', 'link to the message before': 'bg-truck text-ink', 'counts by kind and length': 'bg-brand-soft text-ink' }

export function ShorePage() {
  const info = useInfo()
  return (
    <>
      <PageHead title="One haul, one satellite message">Far from the coast, a boat may only have a slow satellite link. The whole haul, with every length class, fits in one short message. It is signed on the boat, so the office can tell if anything was changed or left out.</PageHead>
      <ErrorBox error={info.error} />{info.data ? <Body info={info.data} /> : !info.error && <Spinner />}
    </>
  )
}
function Body({ info }: { info: Info }) {
  const done = lastHaul()
  const core = useQuery({ queryKey: ['core'], queryFn: async () => Core.load(await (await fetch(wasmUrl)).arrayBuffer()) })
  const caught = useMemo<Catch[]>(() => done?.caught ?? info.hauls[0].fish.map((f, i) => { const mm = Math.round(f.cm * 10), m = info.minimum[f.kind]; return { id: i, kind: f.kind, mm, seen: 5, share: 100, reason: m && Math.abs(mm - m) < info.margin ? 2 : 0 } }), [done, info])
  const messages = useMemo(() => {
    if (!core.data) return []
    let last: Uint8Array = new Uint8Array(4)
    return [0, 1, 2].map((n) => {
      const part = caught.filter((_, i) => Math.floor((i * 3) / caught.length) === n)
      const m = core.data.pack({ vessel: 77001, start: 1798200000 + 9000 * n, lat: 55.0123 + 0.08 * n, lon: -1.0321 - 0.05 * n, sequence: 41 + n, haul: n + 1, minutes: 95 + 7 * n, good: done?.good ?? 100 }, part, info.minimum, info.margin, info.key, last)
      last = m.slice(-12, -8)
      return m
    })
  }, [core.data, caught, info, done])
  const [show, setShow] = useState(0), [broken, setBroken] = useState<{ m: number; i: number }>(), [lost, setLost] = useState(false), [over, setOver] = useState<number>()
  const sent = useMemo(() => messages.map((m, n) => (broken?.m === n ? m.map((v, i) => (i === broken.i ? v ^ 1 : v)) : m)), [messages, broken])
  const order = lost ? [0, 2] : [0, 1, 2]
  const wire = order.map((n) => sent[n]).filter(Boolean).map(hex)
  const got = useQuery({ queryKey: ['shore', wire], queryFn: () => api.shore(wire), enabled: wire.length > 0, placeholderData: (p) => p })
  const m = sent[show]
  if (core.error) return <ErrorBox error={core.error} />
  if (!m) return <Spinner />
  const total = messages.reduce((a, b) => a + b.length, 0)
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5 min-w-0">
        <Section title="On the boat" note={done ? `Your last run, “${done.name}”, split into three hauls.` : 'Made from the hand measurements of the first haul, split into three. Run the belt on the first page to send your own.'}>
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Message">{[0, 1, 2].map((n) => <button key={n} aria-pressed={show === n} className={show === n ? 'btn-primary' : 'btn-ghost'} onClick={() => setShow(n)}>Haul {n + 1}, {messages[n].length} bytes</button>)}</div>
          <div className="h-2 rounded-sm bg-panel"><div className="h-2 rounded-sm bg-brand" style={{ width: `${(100 * m.length) / info.message}%` }} /></div>
          <p className="text-sm mt-1 mb-3">{m.length} of the {info.message} bytes that fit in one Iridium message.</p>
          <p className="text-sm mb-2">Press any byte to change one bit of it on the way.</p>
          <div className="flex flex-wrap gap-0.5 font-mono text-xs" role="group" aria-label="Bytes of the message" onMouseLeave={() => setOver(undefined)}>{[...m].map((v, i) => { const f = field(i, m.length), bad = broken?.m === show && broken.i === i; return (
            <button key={i} aria-label={`${v.toString(16).padStart(2, '0')}, byte ${i}, ${f}`} aria-pressed={bad} onMouseEnter={() => setOver(i)} onFocus={() => setOver(i)} onClick={() => setBroken(bad ? undefined : { m: show, i })}
              className={clsx('w-6 h-6 rounded-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-ink', bad ? 'bg-danger text-white' : TONE[f] ?? 'bg-panel text-ink')}>{v.toString(16).padStart(2, '0')}</button>) })}</div>
          <p className="text-sm text-ink-soft mt-2 min-h-5">{over !== undefined && over < m.length ? `Byte ${over}: ${field(over, m.length)}` : 'Grey: heading. Pale blue: counts. Amber: link to the message before. Dark blue: signature.'}</p>
          <div className="flex flex-wrap gap-2 mt-3"><button className="btn-ghost" aria-pressed={lost} onClick={() => setLost(!lost)}>{lost ? 'Bring back message 2' : 'Lose message 2'}</button><button className="btn-ghost" disabled={!broken && !lost} onClick={() => { setBroken(undefined); setLost(false) }}>Undo</button></div>
        </Section>
        <Section title="Why not send the video?"><dl className="grid grid-cols-2 gap-4"><Stat label="Three haul reports" value={`${total} bytes`} /><Stat label="Six cameras for one day" value="about 390 GB" note="At 6 Mbit/s each. Video stays on board for checks." /></dl></Section>
      </div>
      <div className="space-y-5 min-w-0">
        <Section title="At the office"><ErrorBox error={got.error} />
          <ol className="space-y-3">{got.data?.messages.map((x, i) => <li key={i} className="rounded-md border border-line p-3"><Got x={x} info={info} /></li>)}</ol>
        </Section>
        <Logbook info={info} got={got.data?.messages ?? []} />
      </div>
    </div>
  )
}
function Got({ x, info }: { x: Received; info: Info }) {
  if (!x.ok) return <div role="alert"><Chip tone="danger">Refused</Chip><p className="text-sm mt-1.5">{big(x.why)}. The message was changed or damaged on the way, so nothing in it is used.</p></div>
  const h = x.haul, low = h.kinds.reduce((a, k) => a + k.below, 0), near = h.kinds.reduce((a, k) => a + k.close, 0)
  return (
    <div>
      <div className="flex flex-wrap gap-2 items-center"><Chip tone="good">Signature right</Chip>{x.missing > 0 && <Chip tone="danger">{x.missing} message{x.missing > 1 ? 's' : ''} missing before this one</Chip>}{x.missing === 0 && x.follows === false && <Chip tone="warn">Does not link to the one before</Chip>}<span className="text-sm font-medium">Vessel {h.vessel}, haul {h.haul}</span></div>
      <p className="text-sm text-ink-soft mt-1">{new Date(h.start * 1000).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC, {h.lat.toFixed(3)}° N, {Math.abs(h.lon).toFixed(3)}° W, {h.minutes} minutes, {h.good}% good pictures</p>
      <p className="text-sm mt-1.5">{h.fish} fish: {h.kinds.map((k) => `${k.count} ${info.names[k.kind]}`).join(', ')}. <strong>{low} below the minimum size</strong>, {near} too close to call, {h.review} for a person to check.</p>
      <details className="mt-2"><summary className="text-sm text-brand cursor-pointer">Lengths in this message</summary><div className="mt-2 max-w-md"><Lengths info={info} rows={h.kinds.flatMap((k) => k.bins.flatMap(([cm, n]) => Array.from({ length: n }, () => ({ kind: k.kind, cm }))))} /></div></details>
    </div>
  )
}
function Logbook({ info, got }: { info: Info; got: Received[] }) {
  const seen = info.names.map((_, k) => got.reduce((a, x) => a + (x.ok ? (x.haul.kinds.find((y) => y.kind === k)?.count ?? 0) : 0), 0))
  const [log, setLog] = useState<number[]>(), key = seen.join()
  useEffect(() => { if (!log && seen.some(Boolean)) setLog(seen.map((n, k) => (k === 3 ? Math.round(n * 0.6) : n))) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!log) return null
  const rows = info.names.map((n, k) => { const gap = seen[k] - log[k], room = 2 * Math.sqrt(Math.max(seen[k], log[k], 1)) * 0.5 + 1; return { n, k, gap, ask: Math.abs(gap) > room } })
  return (
    <Section title="Compare with the skipper's logbook" note="The camera is a second opinion, not a judge. Differences larger than the camera's own likely error are marked for a talk. I set the cod low as an example. Change the numbers.">
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Logbook and camera"><table className="w-full"><thead><tr className="border-b border-line">{['Kind', 'Logbook', 'Camera', 'Difference'].map((h) => <th key={h} className="th" scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ n, k, gap, ask }) => <tr key={n} className="border-b border-line/60"><th scope="row" className="td text-left font-normal"><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: COLOURS[k] }} aria-hidden />{big(n)}</th>
          <td className="td"><input type="number" min={0} max={9999} aria-label={`${big(n)} in the logbook`} className="input !w-20 !py-1" value={log[k]} onChange={(e) => setLog(log.map((v, i) => (i === k ? Math.min(9999, Math.max(0, Math.round(+e.target.value || 0))) : v)))} /></td>
          <td className="td font-medium">{seen[k]}</td><td className="td whitespace-nowrap">{gap > 0 ? `+${gap}` : gap} {ask && <Chip tone="warn">Ask about this</Chip>}</td></tr>)}</tbody></table></div>
    </Section>
  )
}
