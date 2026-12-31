import { policyModes, policyParts, securityIllustration as figure } from '../../../../content/guide/security/illustration'
import { drawing, type Theme } from '@master/internal-site/demo/illustration-materials.ts'

// The policy is the ruler: each part heads a column, and a mode's row marks the parts it needs.
const columns = { script: 211, file: 349, element: 468, program: 602 } as const
const policyCenter = 410

export default {
  id: 'content-security-policy',
  render(theme: Theme) {
    const { scene, codeParts, label, text } = drawing(theme)
    const l = figure.labels
    const tones = Object.fromEntries(policyParts.flatMap(part => 'id' in part ? [[part.id, part.tone]] : []))
    const ids = Object.keys(columns) as (keyof typeof columns)[]
    return scene(figure.title, figure.alt, `
      <style>
        .code-part > .code { white-space: pre; }
        .policy-column { position: absolute; top: 128px; height: 292px; width: 1px; background: color-mix(in srgb, var(--annotation-ink) 30%, var(--ui-line-hair)); }
        .policy-head { position: absolute; top: 158px; translate: -50% 0; padding: 0 8px; background: var(--ui-surface-stage); white-space: nowrap; }
        .policy-head > .note { color: var(--annotation-ink); }
        .policy-row { position: absolute; left: 48px; width: 624px; border-top: 1px solid var(--ui-line-hair); }
        .policy-dot { position: absolute; width: 11px; height: 11px; translate: -50% -50%; border-radius: 50%; background: var(--annotation-ink); box-shadow: 0 0 0 5px var(--ui-surface-stage); }
      </style>
      ${text(48, 58, l.policy, 'title')}
      ${ids.map(id => `<i class="policy-column" data-tone="${tones[id]}" style="left:${columns[id]}px"></i>
      <div class="policy-head" data-tone="${tones[id]}" style="left:${columns[id]}px">${label(l[id], 'note')}</div>`).join('')}
      ${codeParts(policyCenter, 92, [...policyParts])}
      ${policyModes.map(({ name, needs }, index) => {
        const y = 200 + index * 44
        return `<i class="policy-row" style="top:${y}px"></i>
        ${text(48, y + 12, name, 'code')}
        ${needs.map(id => `<i class="policy-dot" data-tone="${tones[id]}" style="left:${columns[id]}px;top:${y + 22}px"></i>`).join('')}`
      }).join('')}
    `)
  }
}
