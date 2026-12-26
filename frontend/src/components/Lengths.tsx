import type { Info } from '../api/types'
import { big, COLOURS } from '../lib/kinds'

/** One small row of columns for each kind, all on the same scale of centimetres. */
export function Lengths({ info, rows }: { info: Info; rows: { kind: number; cm: number }[] }) {
  const from = 20, to = 56, bins = to - from, W = 340, x = (v: number) => ((v - from) / bins) * W
  const table = info.names.map((_, k) => { const b = Array(bins).fill(0) as number[]; rows.filter((r) => r.kind === k).forEach((r) => b[Math.min(bins - 1, Math.max(0, Math.floor(r.cm) - from))]++); return b })
  const top = Math.max(4, ...table.flat())
  return (
    <div>
      {info.names.map((n, k) => {
        const min = info.minimum[k] / 10, t = rows.filter((r) => r.kind === k)
        return (
          <svg key={n} viewBox={`0 -14 ${W} 48`} className="w-full" role="img" aria-label={`${big(n)}: ${t.length} fish${min ? `, ${t.filter((r) => r.cm < min).length} below ${min} cm` : ''}`}>
            <text x={0} y={-3} fontSize={11} fill="#4a5e65">{big(n)}</text>
            <line x1={0} x2={W} y1={30} y2={30} stroke="#ccd8db" />
            {table[k].map((v, i) => v > 0 && <rect key={i} x={x(from + i) + 1} y={30 - (v / top) * 30} width={W / bins - 2} height={(v / top) * 30} rx={1.5} fill={COLOURS[k]}><title>{`${from + i} to ${from + i + 1} cm: ${v}`}</title></rect>)}
            {min > from && <line x1={x(min)} x2={x(min)} y1={-2} y2={30} stroke="#b3261e" strokeWidth={1.5} strokeDasharray="3 2" />}
          </svg>)
      })}
      <svg viewBox={`0 0 ${W} 14`} className="w-full" aria-hidden>{[20, 30, 40, 50].map((v) => <text key={v} x={x(v)} y={11} fontSize={10} fill="#4a5e65" textAnchor={v === 20 ? 'start' : 'middle'}>{v} cm</text>)}</svg>
    </div>
  )
}
