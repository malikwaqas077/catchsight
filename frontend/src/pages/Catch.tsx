import { Pause, Play, RotateCcw, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Sea } from '../api/client'
import type { Haul, Info } from '../api/types'
import { Chip, ErrorBox, PageHead, Section, Slider, Spinner, Stat } from '../components/ui'
import { Lengths } from '../components/Lengths'
import type { Catch } from '../core/core'
import { type Engine, engine, type Seen } from '../core/engine'
import { draw } from '../lib/draw'
import { useInfo } from '../lib/hooks'
import { big, cm, COLOURS, pct, why } from '../lib/kinds'
import { keepHaul } from '../lib/store'

const STEP = 120
const EFFECTS: [keyof Sea, string][] = [['drops', 'Water drops on the lens'], ['salt', 'Dried salt'], ['shake', 'Movement'], ['dark', 'Little light'], ['glare', 'Glare from a lamp']]

export function CatchPage() {
  const info = useInfo()
  return (
    <>
      <PageHead title="Reading the catch as it passes">A small network names, counts and measures every fish on the belt. It runs in this browser, on your own device, just as it would run on a small computer beside the camera. These are photos of real fish that the network has never seen, joined into one moving belt.</PageHead>
      <ErrorBox error={info.error} />
      {info.data ? <Belt info={info.data} /> : !info.error && <Spinner />}
    </>
  )
}

function Belt({ info }: { info: Info }) {
  const [haul, setHaul] = useState<Haul>(info.hauls[0]), [sea, setSea] = useState<Sea>({}), [running, setRunning] = useState(false), [marks, setMarks] = useState(true)
  const [travel, setTravel] = useState(Math.round(info.window * 1.4 / STEP) * STEP), [caught, setCaught] = useState<Catch[]>([]), [ended, setEnded] = useState(false)
  const [seen, setSeen] = useState<Seen>(), [error, setError] = useState<unknown>(), [ready, setReady] = useState<Engine>()
  const canvas = useRef<HTMLCanvasElement>(null), picture = useRef<HTMLCanvasElement | null>(null), latest = useRef({ sea, marks }), stop = useRef(false), at = useRef(0), good = useRef<boolean[]>([]), all = useRef<Catch[]>([])
  latest.current = { sea, marks }

  const paint = useCallback((s?: Seen) => { if (canvas.current && picture.current) draw(canvas.current, picture.current, latest.current.marks ? s : undefined, info.names, info.minimum, info.px_per_cm) }, [info])
  const keep = (p: ImageBitmap) => { const c = (picture.current ??= document.createElement('canvas')); c.width = p.width; c.height = p.height; c.getContext('2d')!.drawImage(p, 0, 0) }

  useEffect(() => { let on = true; engine(info.reference).then((e) => on && setReady(e), (e) => on && setError(e)); return () => { on = false; stop.current = true } }, [info])
  // While the belt stands still, look again whenever the conditions change.
  const key = JSON.stringify([haul.key, sea, travel])
  useEffect(() => {
    if (!ready || running) return
    let on = true
    const t = setTimeout(async () => { try { const p = await api.frame(haul.key, travel, sea); if (!on) return; keep(p); const s = await ready.look(p, undefined, info.limits); if (on) { setSeen(s); paint(s) } } catch (e) { if (on) setError(e) } }, 150)
    return () => { on = false; clearTimeout(t) }
  }, [key, ready, running]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => paint(seen), [marks]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fresh: boolean) {
    if (!ready) return
    setError(undefined); stop.current = false; setRunning(true)
    try {
      if (fresh) { at.current = 0; good.current = []; all.current = []; setCaught([]); setEnded(false); await ready.start(info.px_per_cm, info.minimum, info.margin) }
      const get = (t: number) => api.frame(haul.key, t, latest.current.sea)
      const last = Math.ceil(haul.length / STEP) * STEP
      let next: Promise<ImageBitmap> | undefined = at.current < last ? get(at.current + STEP) : undefined
      while (at.current < last && !stop.current) {
        const p = await next!
        const t = at.current + STEP
        next = t < last ? get(t + STEP) : undefined
        next?.catch(() => {})
        keep(p)
        const s = await ready.look(p, (STEP * 320) / info.window, info.limits)
        at.current = t; good.current.push(s.good)
        if (s.caught.length) { all.current = [...all.current, ...s.caught]; setCaught(all.current) }
        setSeen(s); setTravel(t); paint(s)
        await new Promise(requestAnimationFrame)
      }
      if (at.current >= last) {
        all.current = [...all.current, ...(await ready.end()).caught]
        setCaught(all.current); setEnded(true)
        keepHaul({ name: haul.name, caught: all.current, good: Math.round((100 * good.current.filter(Boolean).length) / Math.max(1, good.current.length)) })
      }
    } catch (e) { setError(e) }
    setRunning(false)
  }
  const pick = (h: Haul) => { stop.current = true; at.current = 0; setHaul(h); setCaught([]); setEnded(false); setTravel(Math.round(info.window * 1.4 / STEP) * STEP) }
  const midway = at.current > 0 && !ended
  const counts = info.names.map((_, k) => caught.filter((c) => c.kind === k)), low = (k: number, mm: number) => info.minimum[k] > 0 && mm < info.minimum[k]
  const ask = caught.filter((c) => c.reason)

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-5 min-w-0">
        <section className="card overflow-hidden" aria-label="Camera">
          <div className="relative bg-road">
            <canvas ref={canvas} width={924} height={771} className="w-full block" role="img" aria-label={seen ? `Camera picture with ${seen.fish.length} fish marked` : 'Camera picture'} />
            {!seen && !error && <div className="absolute inset-0 grid place-items-center text-white text-sm">Loading the network</div>}
            {seen && !seen.good && <div className="absolute top-3 left-3"><Chip tone="danger">Poor picture: clean the lens or check the light</Chip></div>}
          </div>
          <div className="p-3 flex flex-wrap items-center gap-2">
            {running ? <button className="btn-primary" onClick={() => { stop.current = true }}><Pause size={16} aria-hidden /> Pause</button>
              : <button className="btn-primary" disabled={!ready} onClick={() => run(!midway)}><Play size={16} aria-hidden /> {midway ? 'Go on' : ended ? 'Run it again' : 'Run the belt'}</button>}
            {midway && !running && <button className="btn-ghost" onClick={() => run(true)}><RotateCcw size={16} aria-hidden /> Start over</button>}
            <label className="text-sm flex items-center gap-2 px-2"><input type="checkbox" className="accent-brand" checked={marks} onChange={(e) => setMarks(e.target.checked)} /> Show what the network finds</label>
            {seen && <span className="ml-auto text-sm text-ink-soft" data-testid="speed">{seen.ms.toFixed(0)} ms a picture on this device</span>}
          </div>
        </section>
        <ErrorBox error={error} />
        <div className="grid gap-5 md:grid-cols-2">
          <Section title="Choose a haul"><div className="space-y-2">{info.hauls.map((h) => (
            <button key={h.key} aria-pressed={h.key === haul.key} disabled={running} onClick={() => pick(h)} className={`w-full text-left rounded-md border px-3 py-2 ${h.key === haul.key ? 'border-brand bg-brand-soft' : 'border-line hover:bg-panel'}`}>
              <span className="block text-sm font-medium">{h.name}</span><span className="block text-xs text-ink-soft">{h.about}. {h.fish.length} fish.</span></button>))}</div></Section>
          <Section title="Make it hard" note="Changes show at once, also while the belt runs."><div className="space-y-2.5">{EFFECTS.map(([k, label]) => <Slider key={k} label={label} value={sea[k] ?? 0} min={0} max={1} step={0.1} onChange={(v) => setSea((s) => ({ ...s, [k]: v }))} />)}</div></Section>
        </div>
      </div>
      <div className="space-y-5 min-w-0">
        <Section title={ended ? 'The haul' : 'Counted so far'} note={ended ? 'Compared with what a marine biologist wrote down for these fish.' : 'Each fish counts once, when it leaves the picture.'}>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Count by kind"><table className="w-full">
            <thead><tr className="border-b border-line"><th className="th !pl-0" scope="col">Kind</th><th className="th text-right" scope="col">Camera</th>{ended && <th className="th text-right" scope="col">True</th>}<th className="th text-right" scope="col">Too small</th>{ended && <th className="th text-right !pr-0" scope="col">True</th>}</tr></thead>
            <tbody>{info.names.map((n, k) => { const t = haul.fish.filter((f) => f.kind === k); return (
              <tr key={n} className="border-b border-line/60"><th scope="row" className="td !pl-0 !py-1.5 text-left font-normal whitespace-nowrap"><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: COLOURS[k] }} aria-hidden />{big(n)}</th>
                <td className="td !py-1.5 text-right font-medium">{counts[k].length}</td>{ended && <td className="td !py-1.5 text-right text-ink-soft">{t.length}</td>}
                <td className="td !py-1.5 text-right font-medium">{info.minimum[k] ? counts[k].filter((c) => low(k, c.mm)).length : '–'}</td>{ended && <td className="td !py-1.5 !pr-0 text-right text-ink-soft">{info.minimum[k] ? t.filter((f) => low(k, f.cm * 10)).length : '–'}</td>}</tr>) })}
              <tr data-testid="total"><th scope="row" className="td !pl-0 text-left font-medium">All</th><td className="td text-right font-semibold">{caught.length}</td>{ended && <td className="td text-right text-ink-soft">{haul.fish.length}</td>}<td className="td text-right font-semibold">{caught.filter((c) => low(c.kind, c.mm)).length}</td>{ended && <td className="td !pr-0 text-right text-ink-soft">{haul.fish.filter((f) => low(f.kind, f.cm * 10)).length}</td>}</tr></tbody></table></div>
          {ended && <p className="text-sm mt-3"><a className="underline text-brand font-medium" href="#/shore">Send this haul to shore</a></p>}
        </Section>
        <Section title="Lengths" note="Fish left of the line are below the minimum size for that kind."><Lengths info={info} rows={caught.map((c) => ({ kind: c.kind, cm: c.mm / 10 }))} /></Section>
        <Section title={`For a person to check: ${ask.length}`} note="The camera says when it is not sure, instead of guessing.">
          {ask.length ? <ul className="text-sm divide-y divide-line/60 max-h-56 overflow-y-auto" tabIndex={0} aria-label="Fish to check">{[...ask].reverse().map((c) => <li key={c.id} className="py-1.5 flex gap-2"><span className="font-medium whitespace-nowrap">{big(info.names[c.kind])}, {cm(c.mm)} cm</span><span className="text-ink-soft ml-auto text-right">{why(c.reason)}</span></li>)}</ul> : <p className="text-sm text-ink-soft">Nothing yet.</p>}
          {ended && <dl className="grid grid-cols-2 gap-3 mt-3"><Stat label="Read without help" value={pct(1 - ask.length / Math.max(1, caught.length))} /><Stat label="Good pictures" value={pct(good.current.filter(Boolean).length / Math.max(1, good.current.length))} /></dl>}
        </Section>
      </div>
      <div className="lg:col-span-2 min-w-0"><Section title="The same test on 60 hauls" note="Twenty belts of each kind, made from other photos of the same test fish. The three above are among them.">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Counting test"><table className="w-full min-w-[720px]"><thead><tr className="border-b border-line">{['Haul', 'Fish passed', 'Counted', 'Worst haul off by', 'Given the wrong kind', 'Really too small', 'Said too small', 'Left for a person'].map((h) => <th key={h} className="th !whitespace-normal" scope="col">{h}</th>)}</tr></thead>
          <tbody>{info.results.hauls.map((h) => <tr key={h.key} className="border-b border-line/60"><th scope="row" className="td text-left font-medium">{info.hauls.find((x) => x.key === h.key)?.name}</th><td className="td">{h.fish.toLocaleString('en-GB')}</td><td className="td">{h.counted.toLocaleString('en-GB')}</td><td className="td">{h.worst}%</td><td className="td">{h.kind_error}%</td><td className="td">{h.below_true}</td><td className="td">{h.below_said}</td><td className="td">{h.asked}%</td></tr>)}</tbody></table></div></Section></div>
      <div className="lg:col-span-2 min-w-0"><OwnPicture info={info} ready={ready} /></div>
    </div>
  )
}

function OwnPicture({ info, ready }: { info: Info; ready?: Engine }) {
  const canvas = useRef<HTMLCanvasElement>(null), [said, setSaid] = useState<string>(), [error, setError] = useState<unknown>(), [file, setFile] = useState<File>(), [server, setServer] = useState<string>()
  async function read(f?: File) {
    if (!f || !ready) return
    setError(undefined); setSaid(undefined); setServer(undefined); setFile(f)
    try {
      const p = await createImageBitmap(f).catch(() => { throw new Error('This is not a picture that can be read. JPEG and PNG work.') })
      const c = canvas.current!, copy = document.createElement('canvas')
      c.width = copy.width = 924; c.height = copy.height = 771
      copy.getContext('2d')!.drawImage(p, 0, 0, 924, 771); p.close()
      const s = await ready.look(await createImageBitmap(copy))
      draw(c, copy, s, info.names, info.minimum, info.px_per_cm)
      setSaid(`${s.fish.length} fish found in ${s.ms.toFixed(0)} ms.`)
    } catch (e) { setError(e) }
  }
  return (
    <Section title="Try your own picture" note="It stays on your device unless you ask the server too. The network knows five kinds of fish on a white belt, seen from above at one fixed distance. With anything else, expect wrong answers. Lengths are only right for that camera.">
      <label className="btn-ghost w-fit focus-within:outline-2 focus-within:outline-brand"><Upload size={16} aria-hidden /> Choose a picture<input type="file" accept="image/*" className="sr-only" disabled={!ready} onChange={(e) => { read(e.target.files?.[0]); e.target.value = '' }} /></label>
      <div className="mt-3"><ErrorBox error={error} /></div>
      <canvas ref={canvas} className={said ? 'w-full max-w-2xl rounded-md mt-3' : 'hidden'} role="img" aria-label="Your picture with the fish marked" />
      {said && <><p role="status" className="text-sm mt-2">{said} {server}</p>
        <button className="btn-ghost mt-2" onClick={() => api.look(file!).then((r) => setServer(`The server found ${r.fish.length} in the same picture.`), setError)}>Check on the server</button><p className="text-xs text-ink-soft mt-1">This sends the picture to my server. It is read, answered and not kept.</p></>}
    </Section>
  )
}
