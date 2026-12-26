/** Yearly cost of monitoring one vessel, three ways. First figures: WWF, Remote Electronic Monitoring in UK Fisheries Management, 2017. */
export interface Costs {
  vessels: number; system: number; install: number; years: number; upkeep: number; drives: number; analyst: number; perAnalyst: number; licence: number; sample: number
  computer: number; hauls: number; message: number; checked: number; model: number
}
export const START: Costs = {
  vessels: 100, system: 8269, install: 2400, years: 5, upkeep: 1200, drives: 120, analyst: 25000, perAnalyst: 15, licence: 2271, sample: 10,
  computer: 900, hauls: 600, message: 0.1, checked: 3, model: 60000,
}
export interface Way { name: string; watched: string; hardware: number; people: number; other: number; total: number }
export function ways(c: Costs): Way[] {
  const gear = (c.system + c.install + 90) / c.years + c.upkeep                 // 90: two spare hard drives, as in the report
  const review = (share: number) => ((c.analyst + c.licence) / c.perAnalyst) * (share / 10)      // the report's analyst looks at 10% of the video of `perAnalyst` vessels
  const way = (name: string, watched: string, hardware: number, people: number, other: number) => ({ name, watched, hardware, people, other, total: hardware + people + other })
  return [
    way('People check a sample', `${c.sample}% of the video`, gear, review(c.sample), c.drives),
    way('People check everything', 'All of the video', gear, review(100), c.drives),
    way('Camera reads, people check the doubtful part', `All of it by the network, ${c.checked}% by people`, gear + c.computer / c.years, review(c.checked), c.drives + c.hauls * c.message + c.model / c.vessels),
  ]
}
/** Smallest fleet for which the third way costs no more than the first, or undefined if it never does. */
export function breakEven(c: Costs) {
  const a = ways({ ...c, vessels: 1e12 }), room = a[0].total - a[2].total
  return room > 0 ? Math.max(1, Math.ceil(c.model / room - 1e-9)) : undefined
}
