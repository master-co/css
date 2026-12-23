import { expect, test } from '@playwright/test'
import init from './init'

test('1,000 single-node insertions avoid repeated key searches and prefix reads', async ({ page }) => {
  await init(page)
  const result = await page.evaluate(() => {
    const runtime = globalThis.__MASTER_CSS_RUNTIME_TEST__
    const { utilitiesLayer: layer } = runtime as unknown as { utilitiesLayer: { rules: unknown[] } }
    let indexedReads = 0
    let linearSearches = 0
    Object.defineProperty(layer, 'rules', { value: new Proxy(layer.rules, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) indexedReads++
        if (property === 'some' || property === 'find' || property === 'findIndex') linearSearches++
        return Reflect.get(target, property, receiver)
      }
    }) })
    const classes = Array.from({ length: 1000 }, (_, index) => `(width:${1000 + index}px)`)
    runtime.ensureClassRules(classes)
    const result = { indexedReads, linearSearches, rules: layer.rules.length }
    runtime.deleteClassRules(classes.slice(-1))
    runtime.ensureClassRules(classes.slice(-1))
    return result
  })
  expect(result.rules).toBe(1000)
  expect(result.linearSearches).toBe(0)
  expect(result.indexedReads).toBeLessThan(3000)
})

test('mixed node counts preserve CSSOM order across middle and tail changes, refresh and reset', async ({ page }) => {
  await init(page, undefined, {
    utilities: ['base', 'defaults', 'components', 'utilities'].flatMap((layer) =>
      ['a', 'b', 'c', 'd'].map((suffix, order) => ({
        kind: 'static' as const, name: `${layer}-${suffix}`,
        body: order % 2 ? [{ type: 'declaration' as const, property: 'display', value: [{ type: 'text' as const, value: 'block' }] }] :
          ['&', '&:hover', '&:focus'].map((selector, index) => ({ type: 'rule' as const, selector, body: [
            { type: 'declaration' as const, property: 'color', value: [{ type: 'text' as const, value: ['red', 'blue', 'green'][index] }] }
          ] }))
      }))
    )
  })
  const states = await page.evaluate(() => {
    const runtime = globalThis.__MASTER_CSS_RUNTIME_TEST__
    const states: boolean[] = []
    const names = (suffixes: string[]) => ['base', 'defaults', 'components', 'utilities']
      .flatMap(layer => suffixes.map(suffix => `${layer}-${suffix}@layer(${layer})`))
    const check = () => {
      const expected = document.createElement('style')
      expected.media = 'not all'
      expected.textContent = runtime.snapshot().cssText
      document.head.append(expected)
      const actual = document.querySelector<HTMLStyleElement>('#master-css')!.sheet!
      states.push(JSON.stringify([...actual.cssRules].map(rule => rule.cssText))
        === JSON.stringify([...expected.sheet!.cssRules].map(rule => rule.cssText)))
      expected.remove()
    }
    for (const suffixes of [['b', 'd'], ['a'], ['c']]) {
      runtime.ensureClassRules(names(suffixes))
      check()
    }
    for (const suffixes of [['a'], ['c'], ['d']]) {
      runtime.deleteClassRules(names(suffixes))
      check()
    }
    runtime.ensureClassRules(names(['a', 'c', 'd']))
    check()
    runtime.refresh()
    check()
    runtime.disconnect().observe()
    runtime.ensureClassRules(names(['c', 'a', 'b', 'd']))
    check()
    return states
  })
  expect(states).toEqual(Array(9).fill(true))
})

test('shared rule ownership only updates referring classes', async ({ page }) => {
  await init(page)
  const result = await page.evaluate(() => {
    const runtime = globalThis.__MASTER_CSS_RUNTIME_TEST__
    type Rule = { key: string }
    const host = runtime as unknown as {
      classUtilities: Map<string, Rule[]>
      utilitiesLayer: { get(key: string): Rule }
      syncClassReferences(classes: { className: string, references: { layer: string, key: string }[] }[]): void
    }
    runtime.ensureClassRules(["(display:block)", "(display:none)"])
    // Exercise the host contract for bindings whose classes share stored rules.
    host.syncClassReferences([{ className: 'shared', references: [{ layer: 'utilities', key: '(display:block)' }] }])
    host.syncClassReferences([{ className: 'shared', references: [] }])
    const singleOwnerPreserved = host.classUtilities.get("(display:block)")?.[0] === host.utilitiesLayer.get("(display:block)")
    host.syncClassReferences([{ className: 'shared', references: [{ layer: 'utilities', key: '(display:block)' }] }])
    const unrelated = host.classUtilities.get("(display:none)")
    runtime.deleteClassRules(["(display:block)"])
    return {
      removed: !host.classUtilities.has('shared') && !host.classUtilities.has("(display:block)"),
      singleOwnerPreserved,
      unrelatedPreserved: host.classUtilities.get("(display:none)") === unrelated,
      hiddenIndexed: host.utilitiesLayer.get("(display:none)") === unrelated?.[0]
    }
  })
  expect(result).toEqual({ removed: true, singleOwnerPreserved: true, unrelatedPreserved: true, hiddenIndexed: true })
})

test('rules with rejected nodes keep the native indexes of rules with several nodes', async ({ page }) => {
  const declaration = (property: string, value: string) =>
    ({ type: 'declaration' as const, property, value: [{ type: 'text' as const, value }] })
  await init(page, undefined, {
    utilities: [
      { kind: 'static', name: 'probe-two', body: [declaration('color', 'red'), { type: 'rule', selector: '&:hover', body: [declaration('color', 'blue')] }] },
      // No browser accepts this pseudo-element, so the rule keeps no native node.
      { kind: 'static', name: 'probe-bad', body: [{ type: 'rule', selector: '&::-probe-unknown', body: [declaration('color', 'red')] }] },
      { kind: 'static', name: 'probe-one', body: [declaration('margin', '0')] },
      { kind: 'static', name: 'probe-solo', body: [declaration('padding', '0')] }
    ]
  })
  const mismatches = await page.evaluate(() => {
    const runtime = globalThis.__MASTER_CSS_RUNTIME_TEST__
    console.error = () => {}
    const names = ['probe-two', 'probe-bad', 'probe-one', 'probe-solo']
    const mismatches: string[] = []
    const permutations = (list: string[]): string[][] => list.length < 2
      ? [list]
      : list.flatMap((name, index) => permutations(list.toSpliced(index, 1)).map(rest => [name, ...rest]))
    const native = (style: HTMLStyleElement) => [...style.sheet!.cssRules].map(rule => rule.cssText).join('')
    for (const added of permutations(names)) for (const removed of permutations(names)) {
      for (const name of added) runtime.ensureClassRules([name])
      for (const name of removed.slice(0, 3)) {
        runtime.deleteClassRules([name])
        const expected = document.createElement('style')
        expected.media = 'not all'
        expected.textContent = runtime.snapshot().cssText
        document.head.append(expected)
        if (native(document.querySelector('#master-css')!) !== native(expected)) mismatches.push(`${added} -> ${removed}`)
        expected.remove()
      }
      runtime.deleteClassRules(names)
    }
    return mismatches
  })
  expect(mismatches).toEqual([])
})
