import { expect, test } from 'vitest'
import { breakEven, START, ways } from './cost'

test('the sample case gives the total of the 2017 report', () => {
  expect(ways(START)[0].total).toBeCloseTo(5290, -1)
})
test('checking everything costs ten times the people of a 10% sample', () => {
  const [a, b] = ways(START)
  expect(b.people / a.people).toBeCloseTo(10)
})
test('the break-even fleet is exact', () => {
  const n = breakEven(START)!
  const at = (v: number) => { const w = ways({ ...START, vessels: v }); return w[2].total - w[0].total }
  expect(at(n)).toBeLessThanOrEqual(0)
  expect(at(n - 1)).toBeGreaterThan(0)
  expect(breakEven({ ...START, checked: 10 })).toBeUndefined()
})
