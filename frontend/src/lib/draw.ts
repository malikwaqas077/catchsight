import { type Fish, GH, GW, H, W } from '../core/core'
import { COLOURS } from './kinds'

const small = () => { const c = document.createElement('canvas'); c.width = GW; c.height = GH; return c }
let mask: HTMLCanvasElement | undefined

/** The picture with each fish tinted, named and measured. */
export function draw(to: HTMLCanvasElement, picture: CanvasImageSource, seen: { fish: Fish[]; label: Uint8Array } | undefined, names: string[], minimum: number[], pxPerCm: number) {
  const g = to.getContext('2d')!, sx = to.width / W, sy = to.height / H
  g.drawImage(picture, 0, 0, to.width, to.height)
  if (!seen) return
  mask ??= small()
  const m = mask.getContext('2d')!, d = m.createImageData(GW, GH)
  const rgb = COLOURS.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  seen.label.forEach((v, i) => { if (v) { const c = rgb[seen.fish[v - 1].kind]; d.data.set([c[0], c[1], c[2], 150], i * 4) } })
  m.putImageData(d, 0, 0)
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
  g.drawImage(mask, 0, 0, to.width, to.height)
  g.font = `600 ${Math.round(to.width / 66)}px "Inter Variable", sans-serif`
  g.textBaseline = 'middle'
  for (const f of seen.fish) {
    const size = f.length / pxPerCm, low = minimum[f.kind] > 0 && size * 10 < minimum[f.kind], text = `${names[f.kind]} ${size.toFixed(1)}`
    const w = g.measureText(text).width + 22, h = to.width / 40, x = Math.min(to.width - w - 2, Math.max(2, f.x * sx - w / 2)), y = Math.min(to.height - h - 2, Math.max(2, f.y * sy - h / 2))
    g.fillStyle = low ? 'rgba(150,20,16,.92)' : 'rgba(11,42,52,.86)'
    g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill()
    g.fillStyle = COLOURS[f.kind]; g.beginPath(); g.arc(x + 10, y + h / 2, 4.5, 0, 7); g.fill()
    g.fillStyle = '#fff'; g.fillText(text, x + 18, y + h / 2 + 1)
  }
}
