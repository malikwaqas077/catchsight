import type { Catch } from '../core/core'
/** The last haul that was read, so that the shore page can send it. */
export interface Done { name: string; caught: Catch[]; good: number }
let done: Done | undefined
export const lastHaul = () => done
export const keepHaul = (d: Done) => { done = d }
