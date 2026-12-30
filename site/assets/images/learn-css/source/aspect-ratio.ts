import { ink, label, path, plate, rect, tint } from './plate'

function tile(center: number, borderBox: boolean) {
  const scale = 1.6, y = 247
  const w = (borderBox ? 160 : 180) * scale
  const h = (borderBox ? 90 : 110) * scale
  const x = center - w / 2, top = y - h / 2
  const edge = scale * 2, inset = scale * 10
  return label(center, 109, borderBox ? 'border-box' : 'content-box', 22, ink.muted)
    + rect(x, top, w, h, borderBox ? ink.blue : ink.muted)
    + rect(x + edge, top + edge, w - edge * 2, h - edge * 2, tint(ink.amber, 17))
    + rect(x + inset, top + inset, w - inset * 2, h - inset * 2, tint(ink.blue, 11),
      borderBox ? ink.line : ink.blue)
    + label(center, y, borderBox ? '140 × 70' : '160 × 90', 24)
    + path(`M${x} ${top + h + 5}V363h${w}V${top + h + 5}`, ink.muted)
    + label(center, 391, borderBox ? '160 × 90' : '180 × 110', 23)
}
export default plate('aspect-ratio',
  label(360, 48, 'width: 160px  ·  aspect-ratio: 16 / 9', 21)
  + tile(191, false)
  + tile(529, true)
  + label(360, 444, 'padding: 8px  ·  border: 2px solid', 19, ink.muted))
