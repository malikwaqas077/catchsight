import type { Info } from '../api/types'
import { ErrorBox, PageHead, Section, Spinner } from '../components/ui'
import { useInfo } from '../lib/hooks'
import { big } from '../lib/kinds'

const Rows = ({ rows }: { rows: string[][] }) => <dl className="space-y-3">{rows.map(([a, b]) => <div key={a}><dt className="font-medium text-sm">{a}</dt><dd className="text-sm text-ink-soft">{b}</dd></div>)}</dl>
const FIRST = [
  ['Weeks 1 to 4', 'Go to sea and watch. See where a camera can hang, what the crew do with their hands, and how fast the fish pass. Record video from one boat.'],
  ['Months 2 to 4', 'Label that video with someone who knows the fish. Test this network on it as it is, expect it to do badly, and measure how badly.'],
  ['Months 5 to 9', 'Retrain on the boat\'s own pictures. Put the camera computer and the gateway on board in silent mode: they write down, nobody acts on it.'],
  ['After that', 'Compare hauls with an observer or a landing record. Only then talk about what the numbers may be used for.'],
]
const LAW = [
  ['People in the picture', 'Point the camera at the belt only, tell the crew, and blur anyone who leans in. Video of people is personal data under UK GDPR and will probably need an impact assessment first.'],
  ['Evidence', 'A signature shows that a message was not changed after it was signed. It does not show that the camera saw the whole catch. Sealed housings, belt sensors and the good-picture share all help with that.'],
  ['Keys', 'Each device needs its own key, in protected memory, and a way to cancel it. The demo key here is public so that you can break things.'],
  ['Equipment on a vessel', 'Expect tests for salt mist, vibration, heat and radio interference. IEC 60945 is the usual reference for ship electronics. UKCA or CE marking and the radio rules apply to the finished product.'],
  ['Who decides', 'A person decides about any fish that the camera is unsure of, and about any difference with the logbook.'],
]
export function LimitsPage() {
  const info = useInfo()
  return (
    <>
      <PageHead title="What this does not show">The fish are real and the network has never seen them. The boat, the weather and the satellite are simulated. This page says what would have to change before anyone relied on it.</PageHead>
      <ErrorBox error={info.error} />{info.data ? <Body info={info.data} /> : !info.error && <Spinner />}
    </>
  )
}
function Body({ info }: { info: Info }) {
  const t = info.results.confusion, sum = t.map((r) => r.reduce((a, b) => a + b, 0))
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5 min-w-0">
        <Section title="Known limits"><ul className="list-disc pl-5 text-sm space-y-1.5">
          <li>All photos come from one laboratory, one camera and one white belt in Denmark. A different belt, camera height or light will need new pictures and training.</li>
          <li>It knows five kinds. Everything else, including saithe and flatfish, is “other”. A real mixed fishery has many more.</li>
          <li>Fish that are completely covered cannot be counted. Hauls that pass in thick layers need something to spread them, or a depth camera and an estimate.</li>
          <li>The moving belt is made of joined photos. Real fish slide, bend and flap.</li>
          <li>Spray, salt, darkness and shaking are simulated by me, and the network was trained on the same kind of simulation. Real ones will differ.</li>
          <li>Logbooks record weight. Turning lengths into weight needs a tested formula for each kind and area, which is not included.</li>
          <li>Minimum sizes are the North Sea ones from <a className="underline" href="https://www.gov.uk/government/publications/minimum-conservation-reference-sizes-mcrs/minimum-conservation-reference-sizes-mcrs-in-uk-waters">gov.uk</a>, read in December 2026. Other areas and exceptions are not covered.</li>
          <li>The gateway keeps waiting messages in memory. A product must also keep them through a power cut.</li></ul></Section>
        <Section title="Where it mixes up the kinds" note="Rows are the true kind, columns the answer, in per cent of the fish found.">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Which kinds are mixed up"><table className="w-full min-w-[520px]"><thead><tr><th className="th" scope="col">True kind</th>{info.names.map((n) => <th key={n} className="th text-right !whitespace-normal" scope="col">{big(n)}</th>)}</tr></thead>
            <tbody>{t.map((r, i) => <tr key={i} className="border-t border-line/60"><th scope="row" className="td !py-1.5 text-left font-normal">{big(info.names[i])}</th>{r.map((v, j) => { const p = (100 * v) / Math.max(1, sum[i]); return <td key={j} className={`td !py-1.5 text-right ${i === j ? 'font-semibold bg-brand-soft' : p >= 3 ? 'bg-warn-soft' : 'text-ink-soft'}`}>{p.toFixed(p > 0 && p < 1 ? 1 : 0)}</td> })}</tr>)}</tbody></table></div>
        </Section>
      </div>
      <div className="space-y-5 min-w-0"><Section title="How I would start with a real boat"><Rows rows={FIRST} /></Section><Section title="Rules and trust" note="A starting list, not legal advice."><Rows rows={LAW} /></Section></div>
    </div>
  )
}
