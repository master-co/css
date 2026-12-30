import { ink, label, path, plate, rect, tint } from './plate'

// Separate the pre-blur silhouette from the box that casts it. The
// dashed edge is common to both panels; a negative spread insets all sides.
function shade(x: number, spread: number) {
  const unit = 2.5
  const inset = -spread * unit
  const top = 146, end = top + 60 * unit
  const extra = (8 + spread) * unit
  const center = x + 125
  const color = spread ? ink.violet : ink.blue
  return label(center, 71, '0 8px 0 ' + (spread ? '-4px' : '0'), 23)
    + rect(x + inset, top + 20 + inset, 250 - 2 * inset, 150 - 2 * inset, tint(color, 17), color)
    + rect(x + inset, end, 250 - 2 * inset, extra, tint(color, 76))
    + path(`M${x} ${top}h250v150h-250z`, ink.muted, '6 5', 1.5)
    + label(center, top + 89, (100 + spread * 2) + ' × ' + (60 + spread * 2), 23)
    + path(`M${center} ${end + extra / 2}V376`, ink.muted, '', 1.5)
    + rect(center - 4, end + extra / 2 - 4, 8, 8, ink.text, 'none', 4)
    + label(center, 403, extra / unit + 'px', 24)
}

export default plate('box-shadow', shade(65, 0) + shade(405, -4))
