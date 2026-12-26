import { useEffect, useRef, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type Sea } from '../api/client'
import type { Info, SeaPoint } from '../api/types'
import { axis, ErrorBox, Key, PageHead, Section, Spinner, tip } from '../components/ui'
import { useInfo } from '../lib/hooks'

const TEXT: Record<string, [string, string]> = {
  drops: ['Water drops', 'Each drop bends and blurs what is behind it.'], salt: ['Dried salt', 'A grey veil that takes away contrast.'], shake: ['Movement', 'Belt, roll and engine during the exposure.'],
  dark: ['Little light', 'A dim and noisy picture.'], glare: ['Glare', 'A lamp reflected in wet fish. Neither network was trained on this.'],
}
const A = '#257de0', B = '#f47230'
export function SeaPage() {
  const info = useInfo()
  return (
    <>
      <PageHead title="What spray, salt and darkness do to it">A clean laboratory photo is easy. I trained the network twice, once on clean photos and once with simulated sea conditions mixed in, and tested both on fish that neither had seen.</PageHead>
      <ErrorBox error={info.error} />{info.data ? <Body info={info.data} /> : !info.error && <Spinner />}
    </>
  )
}
function Body({ info }: { info: Info }) {
  const r = info.results.sea, effects = Object.keys(TEXT)
  const at = (rows: SeaPoint[], e: string, k: number) => rows.find((p) => (p.strength === 0 ? k === 0 : p.effect === e && p.strength === k))
  const mean = (rows: SeaPoint[]) => { const p = rows.filter((x) => x.strength === 1 && x.effect !== 'glare'); return p.reduce((s, x) => s + x.found, 0) / p.length }
  return (
    <div className="space-y-5">
      <Section title="Fish found as conditions get worse" note={<>At full strength, averaged over the first four conditions, the network trained for the sea finds <strong>{mean(r.sea).toFixed(0)}%</strong> of the fish and the one trained on clean photos <strong>{mean(r.clean).toFixed(0)}%</strong>. This has a price: on clean pictures it names {r.sea[0].kind.toFixed(0)}% correctly, and the other {r.clean[0].kind.toFixed(0)}%.</>}>
        <Key items={[{ colour: A, label: 'Trained with sea conditions' }, { colour: B, label: 'Trained on clean photos', kind: 'dash' }]} />
        <div className="grid gap-x-6 gap-y-6 md:grid-cols-2 xl:grid-cols-3">{effects.map((e) => {
          const rows = [0, 0.25, 0.5, 0.75, 1].map((k) => ({ k, sea: at(r.sea, e, k)?.found, clean: at(r.clean, e, k)?.found }))
          return (
            <figure key={e}><figcaption><span className="text-sm font-medium">{TEXT[e][0]}</span><span className="block text-xs text-ink-soft min-h-8">{TEXT[e][1]}</span></figcaption>
              <Sample effect={e as keyof Sea} />
              <div className="h-44 mt-2" role="img" aria-label={`${TEXT[e][0]}: at full strength ${rows[4].sea}% found with sea training, ${rows[4].clean}% without`}><ResponsiveContainer><LineChart data={rows} margin={{ left: 0, right: 10, top: 6, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e4ecee" /><XAxis dataKey="k" type="number" domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} {...axis} /><YAxis {...axis} width={40} unit="%" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} />
                <Tooltip {...tip} labelFormatter={(v) => `Strength ${v}`} formatter={(v, n) => [`${v}%`, n === 'sea' ? 'With sea conditions' : 'Clean photos only']} />
                <Line dataKey="clean" stroke={B} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3, fill: B }} isAnimationActive={false} /><Line dataKey="sea" stroke={A} strokeWidth={2} dot={{ r: 3, fill: A }} isAnimationActive={false} />
              </LineChart></ResponsiveContainer></div></figure>)
        })}</div>
      </Section>
      <Section title="The same results as a table" note="Kind: share of the found fish with the right name. Length: average error. Good pictures: share that passed the camera's own check.">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Results by condition"><table className="w-full min-w-[640px]"><thead><tr className="border-b border-line">{['Condition', 'Strength', 'Found', 'Found, clean training', 'Kind right', 'Kind right, clean training', 'Length error', 'Good pictures'].map((h) => <th key={h} className="th" scope="col">{h}</th>)}</tr></thead>
          <tbody>{r.sea.map((p) => <tr key={p.effect + p.strength} className="border-b border-line/60"><th scope="row" className="td !py-1.5 text-left font-normal">{p.strength ? TEXT[p.effect][0] : 'Clean'}</th><td className="td !py-1.5">{p.strength}</td><td className="td !py-1.5 font-medium">{p.found}%</td><td className="td !py-1.5">{at(r.clean, p.effect, p.strength)?.found}%</td><td className="td !py-1.5 font-medium">{p.kind}%</td><td className="td !py-1.5">{at(r.clean, p.effect, p.strength)?.kind}%</td><td className="td !py-1.5">{p.length_cm.toFixed(1)} cm</td><td className="td !py-1.5">{p.good}%</td></tr>)}</tbody></table></div>
      </Section>
      <Section title="How to read this">
        <p className="text-sm max-w-prose">The network trained for the sea saw the same kind of simulated trouble in training, only on other fish. Real spray will differ, so its lead on a deck is likely to be smaller. Both had the usual small changes of light, colour and angle in training.</p>
      </Section>
      <Section title="Knowing when not to trust the picture">
        <p className="text-sm max-w-prose">The belt has a fixed pattern of slats. Before each answer, the program looks at the empty parts of the belt and measures how much of that pattern is left. When it is gone from more than {Math.round(info.limits.blind * 100)}% of them, or the picture is too dark, the picture is marked as poor. The crew can clean the lens, and the office sees the share of good pictures in every haul report.</p>
      </Section>
    </div>
  )
}
function Sample({ effect }: { effect: keyof Sea }) {
  const c = useRef<HTMLCanvasElement>(null), [bad, setBad] = useState(false)
  useEffect(() => { let on = true; api.frame('piled', 1560, { [effect]: 0.8 }).then((p) => { if (on) c.current?.getContext('2d')?.drawImage(p, 0, 200, 924, 460, 0, 0, 462, 230) }, () => on && setBad(true)); return () => { on = false } }, [effect])
  return bad ? null : <canvas ref={c} width={462} height={230} className="w-full rounded-md bg-panel" role="img" aria-label={`Example picture: ${TEXT[effect][0]} at strength 0.8`} />
}
