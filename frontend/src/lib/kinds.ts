/** One fixed colour for each kind of fish, always next to its name. */
export const COLOURS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']
export const cm = (mm: number) => (mm / 10).toFixed(1)
export const REASONS: [number, string][] = [[1, 'kind not sure'], [2, 'close to the minimum size'], [4, 'never fully in view'], [8, 'poor picture']]
export const why = (r: number) => REASONS.filter(([b]) => r & b).map(([, s]) => s).join(', ')
export const pct = (x: number, d = 0) => `${(100 * x).toFixed(d)}%`
export const big = (s: string) => s[0].toUpperCase() + s.slice(1)
