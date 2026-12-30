import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'
import { figures } from '../../../../learn/figures'

/** Shared drafting ink. A label is always text and participates in the
 * renderer's bounds check. Geometry and units live with each illustration. */
export const ink = {
  line: 'var(--ui-line-mark)', muted: 'var(--ui-text-muted)', text: 'var(--ui-text-strong)',
  base: 'var(--ui-surface-sheet)', blue: 'var(--ui-tone-blue)', violet: 'var(--ui-tone-violet)',
  green: 'var(--ui-tone-green)', amber: 'var(--ui-tone-amber)', red: 'var(--ui-tone-red)'
}
export const tint = (color: string, percent: number) =>
  `color-mix(in oklab, ${color} ${percent}%, ${ink.base})`
export const label = (x: number, y: number, value: string, size = 17, color = ink.text, align = 'middle') =>
  `<text data-label x="${x}" y="${y}" text-anchor="${align}" dominant-baseline="central" fill="${color}" font-size="${size}">${value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</text>`
export const path = (d: string, stroke = ink.line, dash = '', weight = 1) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${weight}" stroke-dasharray="${dash || 'none'}" />`
export const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`
export const ruler = (x: number, y: number, w: number, value: string, color = ink.text, size = 20) =>
  path(`M${x} ${y - 5}v10m0 -5h${w}m0 -5v10`, color)
  + label(x + w / 2, y - 21, value, size, color)

export function plate(id: string, content: string) {
  return {
    id,
    render(theme: Theme) {
      const [title, alt] = figures[id].en
      return drawing(theme).scene(title, alt,
        `<svg width="720" height="480" viewBox="0 0 720 480" font-family="IBM Plex Mono, monospace">${content}</svg>`)
    }
  }
}
