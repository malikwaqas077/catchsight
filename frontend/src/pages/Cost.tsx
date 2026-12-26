import { useState } from 'react'
import { PageHead, Section } from '../components/ui'
import { useInfo } from '../lib/hooks'
import { breakEven, type Costs, START, ways } from '../lib/cost'

const gbp = (v: number) => `£${Math.round(v).toLocaleString('en-GB')}`
type Row = [keyof Costs, string, string, number, number, number]
const KNOWN: Row[] = [
  ['system', 'Camera system', '£', 0, 50000, 1], ['install', 'Fitting it', '£', 0, 50000, 1], ['years', 'Years it lasts', '', 1, 20, 1], ['upkeep', 'Upkeep a year', '£', 0, 50000, 1], ['drives', 'Swapping hard drives a year', '£', 0, 20000, 1],
  ['analyst', 'Analyst salary', '£', 0, 200000, 100], ['perAnalyst', 'Vessels for each analyst at 10%', '', 1, 200, 1], ['licence', 'Review software for each analyst', '£', 0, 50000, 1], ['sample', 'Share of video checked now', '%', 1, 100, 1],
]
const GUESS: Row[] = [
  ['vessels', 'Vessels in the scheme', '', 1, 10000, 1], ['computer', 'Camera computer', '£', 0, 20000, 10], ['hauls', 'Hauls a year', '', 0, 10000, 10], ['message', 'One satellite message', '£', 0, 10, 0.01],
  ['checked', 'Share that people still check', '%', 0, 100, 0.5], ['model', 'Keeping the network up to date, a year', '£', 0, 1000000, 1000],
]
export function CostPage() {
  const info = useInfo(), asked = info.data?.results.hauls
  const [c, setC] = useState<Costs>(START), w = ways(c), top = Math.max(...w.map((x) => x.total)), n = breakEven(c)
  const parts = [['hardware', 'Equipment', '#0e6172'], ['people', 'People', '#f2a600'], ['other', 'Data and software', '#8fb8c0']] as const
  const inputs = (rows: Row[]) => <div className="space-y-2">{rows.map(([k, label, unit, min, max, step]) => (
    <label key={k} className="flex items-center gap-3 text-sm"><span className="flex-1">{label}{unit && ` (${unit})`}</span><input type="number" className="input !w-28" min={min} max={max} step={step} value={c[k]} onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) setC({ ...c, [k]: Math.min(max, Math.max(min, v)) }) }} /></label>))}</div>
  return (
    <>
      <PageHead title="Is it worth it?">Fitting cameras is the easy part. Watching the video is what costs. This compares one vessel for one year in three ways, and says when the network does not pay.</PageHead>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5 min-w-0">
          <Section title="One vessel, one year">
            <div className="flex flex-wrap gap-4 text-xs text-ink-soft mb-3">{parts.map(([k, l, col]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: col }} aria-hidden />{l}</span>)}</div>
            <ul className="space-y-5">{w.map((x) => (
              <li key={x.name}><div className="flex flex-wrap gap-x-3 text-sm"><span className="font-medium">{x.name}</span><span className="text-ink-soft">{x.watched}</span><span className="ml-auto font-semibold text-base">{gbp(x.total)}</span></div>
                <div className="flex gap-0.5 h-5 mt-1" role="img" aria-label={parts.map(([k, l]) => `${l} ${gbp(x[k])}`).join(', ')}>{parts.map(([k, l, col]) => <div key={k} title={`${l}: ${gbp(x[k])}`} style={{ width: `${(100 * x[k]) / top}%`, background: col }} className="rounded-sm" />)}</div>
                <div className="text-xs text-ink-soft mt-1">{parts.map(([k, l]) => `${l} ${gbp(x[k])}`).join(' · ')}</div></li>))}</ul>
          </Section>
          <Section title="What this says"><div className="text-sm space-y-2 max-w-prose" role="status">
            {n ? <p>The network costs no more than checking {c.sample}% by hand once the scheme has <strong>{n.toLocaleString('en-GB')} vessels</strong> or more. {c.vessels < n ? `With ${c.vessels}, it costs ${gbp(w[2].total - w[0].total)} more a vessel.` : `With ${c.vessels}, it saves ${gbp(w[0].total - w[2].total)} a vessel.`}</p> : <p>With these numbers the network never becomes cheaper than checking {c.sample}% by hand, however large the scheme.</p>}
            <p>The stronger argument is coverage. For {gbp(w[2].total)} the whole catch is read. Doing that by hand would cost {gbp(w[1].total)}.</p>
            {asked && <p>In my test the network left {Math.round(asked.reduce((a, h) => a + h.asked * h.counted, 0) / asked.reduce((a, h) => a + h.counted, 0))}% of the fish for a person. Looking at single pictures of those is quicker than watching video, so I guess {START.checked}% of the time. Only a trial can measure that.</p>}
            <p className="text-ink-soft">The cost of the network is mostly fixed, so it helps large schemes first. A first paid trial would need a fishery with many similar boats and few kinds of fish.</p></div></Section>
        </div>
        <div className="space-y-5">
          <Section title="My own guesses" note="No supplier has quoted these. They need real prices.">{inputs(GUESS)}</Section>
          <Section title="From a published study" note={<>WWF, <a className="underline" href="https://www.wwf.org.uk/sites/default/files/2017-10/Remote%20Electronic%20Monitoring%20in%20UK%20Fisheries%20Management_WWF.pdf">Remote Electronic Monitoring in UK Fisheries Management</a>, 2017 prices. The salary leaves out overheads.</>}>{inputs(KNOWN)}</Section>
          <button className="btn-ghost" onClick={() => setC(START)}>Back to the first numbers</button>
        </div>
      </div>
    </>
  )
}
