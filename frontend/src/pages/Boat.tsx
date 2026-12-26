import { useState } from 'react'
import { api } from '../api/client'
import type { Info } from '../api/types'
import { Bars, Chip, ErrorBox, PageHead, Section, Spinner, Stat } from '../components/ui'
import { Engine } from '../core/engine'
import { useInfo } from '../lib/hooks'

export function BoatPage() {
  const info = useInfo()
  return (
    <>
      <PageHead title="Small enough for a boat">Video is too large to send from the sea, so the reading has to happen on board. This page shows what it takes to run there, and lets you time it on the device in your hand.</PageHead>
      <ErrorBox error={info.error} />{info.data ? <Body info={info.data} /> : !info.error && <Spinner />}
    </>
  )
}
function Body({ info }: { info: Info }) {
  const r = info.results, t = r.test, s = r.speed
  const rows = [['Full precision, 32-bit', r.kb.fp32, t.fp32], ['Shrunk to 8-bit', r.kb.int8, t.int8]] as const
  return (
    <div className="space-y-5">
      <Section title="From camera to satellite">
        <ol className="grid gap-3 md:grid-cols-4">{[
          ['Camera over the belt', 'A picture whenever the belt has moved about 10 cm. A light that does not depend on the sun.'],
          ['Camera computer', `Runs the network and follows each fish until it leaves. ARM64, Linux, C++ and ONNX Runtime. The network file is ${(r.kb.int8 / 1024).toFixed(1)} MB.`],
          ['Gateway', `An STM32 microcontroller adds up the haul, signs it and talks to the modem. The program needs ${(r.gateway.flash / 1024).toFixed(1)} KB of flash and ${(r.gateway.ram / 1024).toFixed(1)} KB of memory.`],
          ['Satellite modem', `Iridium short burst data: at most ${info.message} bytes in one message. It is kept and tried again until the network takes it.`],
        ].map(([a, b], i) => <li key={a} className="rounded-md border border-line p-3"><span className="text-xs text-ink-soft">{i + 1}</span><h3 className="font-medium text-sm">{a}</h3><p className="text-sm text-ink-soft mt-1">{b}</p></li>)}</ol>
        <p className="text-sm mt-3 max-w-prose">One C file does the counting, packing and signing on every one of these, on the shore server and in this browser. Tests check that the chip and the server agree on every byte.</p>
      </Section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="What shrinking costs" note={`Tested on ${t.int8.all.fish.toLocaleString('en-GB')} fish in 300 photos. No fish in them was used in training.`}>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Accuracy before and after shrinking"><table className="w-full min-w-[460px]"><thead><tr className="border-b border-line">{['Network', 'Size', 'Found', 'Kind right', 'Length error'].map((h) => <th key={h} className="th" scope="col">{h}</th>)}</tr></thead>
            <tbody>{rows.map(([n, kb, x]) => <tr key={n} className="border-b border-line/60"><th scope="row" className="td text-left font-medium">{n}</th><td className="td whitespace-nowrap">{(kb / 1024).toFixed(1)} MB</td><td className="td">{x.all.found}%</td><td className="td">{x.all.kind}%</td><td className="td whitespace-nowrap">{x.all.length_cm.toFixed(2)} cm</td></tr>)}</tbody></table></div>
          <dl className="grid grid-cols-2 gap-4 mt-4"><Stat label="Length error, fish apart" value={`${t.int8.separated.length_cm.toFixed(2)} cm`} note="Published with this data set: 0.62 cm" /><Stat label="Length error, fish in piles" value={`${t.int8.touching.length_cm.toFixed(2)} cm`} note="Published with this data set: 1.38 cm" /></dl>
          <p className="text-xs text-ink-soft mt-3">The published figures come from the AutoFish paper, on the same five test groups, with much larger networks. They count only its surest detections and mine count every matched fish, so this is a guide and not a contest.</p>
        </Section>
        <Section title="Speed on ARM" note={s ? `${s.board}. Measured by the project's automatic tests, on the haul you see on the first page.` : 'Not measured yet.'}>
          {s && <><Bars rows={s.rows.map((x) => ({ label: `${x.model}, ${x.threads} ${x.threads === 1 ? 'core' : 'cores'}`, value: x.ms, text: `${x.ms.toFixed(0)} ms`, note: `${(1000 / x.ms).toFixed(0)} a second` }))} />
            <p className="text-sm mt-3">Finding, following and counting the fish adds {s.rest_ms.toFixed(2)} ms. {s.same_as_pc}</p>
            <p className="text-xs text-ink-soft mt-2">This is an ARM server core, faster than the ones in a Raspberry Pi or a camera board. A belt at 20 cm a second needs two pictures a second, so there is room, but the real board still has to be timed, warm and in its box.</p></>}
        </Section>
      </div>
      <Yours info={info} />
      <Section title="The gateway has been tested without a boat" note="The real firmware file runs on an emulated STM32, with a pretend camera and a pretend satellite modem on its serial ports.">
        <ul className="text-sm space-y-2 max-w-prose">
          <li className="flex gap-2 items-start"><Chip tone="good">Passes</Chip><span>420 fish go in and one message comes out, the same in every byte as the server would have made.</span></li>
          <li className="flex gap-2 items-start"><Chip tone="good">Passes</Chip><span>The satellite refuses four times. Four hauls still arrive, in order, each linked to the one before.</span></li>
          <li className="flex gap-2 items-start"><Chip tone="good">Passes</Chip><span>Every tenth record is damaged on the wire. Those are dropped and never misread.</span></li>
          <li className="flex gap-2 items-start"><Chip tone="warn">Not done</Chip><span>A real board, a real modem, power use, heat, salt water and vibration.</span></li>
        </ul>
      </Section>
    </div>
  )
}
function Yours({ info }: { info: Info }) {
  const [got, setGot] = useState<{ int8: number; fp32: number; threads: number }>(), [busy, setBusy] = useState(false), [error, setError] = useState<unknown>()
  async function time() {
    setBusy(true); setError(undefined)
    try {
      const out = { int8: 0, fp32: 0, threads: 1 }
      for (const m of ['int8', 'fp32'] as const) {
        const e = new Engine()
        try {
          await e.load(m, info.reference)
          const ms: number[] = []
          for (let i = 0; i < 12; i++) ms.push((await e.look(await api.frame('piled', 1560 + 120 * (i % 4)))).ms)
          out[m] = ms.slice(2).sort((a, b) => a - b)[5]; out.threads = e.threads
        } finally { e.close() }
      }
      setGot(out)
    } catch (e) { setError(e) }
    setBusy(false)
  }
  return (
    <Section title="Time it on your own device" note="Open this page on a phone to see it run on an ARM chip." action={<button className="btn-primary" onClick={time} disabled={busy}>{busy ? 'Timing' : 'Start timing'}</button>}>
      <ErrorBox error={error} />
      {got ? <div role="status"><Bars rows={[{ label: '8-bit', value: got.int8, text: `${got.int8.toFixed(0)} ms` }, { label: '32-bit', value: got.fp32, text: `${got.fp32.toFixed(0)} ms` }]} />
        <p className="text-sm text-ink-soft mt-3">Middle value of ten pictures in WebAssembly, {got.threads} {got.threads === 1 ? 'thread' : 'threads'}. A native program is faster.</p></div> : !error && <p className="text-sm text-ink-soft">{busy ? 'Reading 12 pictures with each network.' : 'Takes a few seconds.'}</p>}
    </Section>
  )
}
