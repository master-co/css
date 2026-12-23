import { parse } from 'svelte/compiler'
import { expect, test } from 'vitest'
import defaultManifest from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { extractSvelteClasses } from '../../src/source/adapters/svelte'
import { MasterCSSScanner } from '../../src/scanner'

const cases = [
  {
    name: 'if, else-if and else',
    markup: '{#if enabled}<div class="(display:block)"/>{:else if other}<div class="(display:none)"/>{:else}<div class="(display:flex)"/>{/if}',
    classes: ["(display:block)", "(display:none)", "(display:flex)"]
  },
  {
    name: 'each body and empty fallback',
    markup: '{#each items as item}<div class="(display:grid)"/>{:else}<div class="(display:inline)"/>{/each}',
    classes: ["(display:grid)", "(display:inline)"]
  },
  {
    name: 'await pending, resolved and rejected',
    markup: '{#await promise}<div class="(display:block)"/>{:then value}<div class="(display:flex)"/>{:catch error}<div class="(display:none)"/>{/await}',
    classes: ["(display:block)", "(display:flex)", "(display:none)"]
  },
  {
    name: 'await shorthand then',
    markup: '{#await promise then value}<div class="(display:block)"/>{:catch error}<div class="(display:none)"/>{/await}',
    classes: ["(display:block)", "(display:none)"]
  },
  {
    name: 'await shorthand catch',
    markup: '{#await promise catch error}<div class="(display:flex)"/>{/await}',
    classes: ["(display:flex)"]
  },
  {
    name: 'nested alternate blocks and class directives',
    markup: '{#if enabled}<div class="(display:block)"/>{:else}{#each items as item}<div class="(display:none)"/>{:else}{#await promise}<div class="(display:grid)"/>{:then value}<div class="(display:inline)"/>{:catch error}<div class:active={enabled}/>{/await}{/each}{/if}',
    classes: ["(display:block)", "(display:none)", "(display:grid)", "(display:inline)", "active"]
  },
  {
    name: 'snippet body nested in alternate',
    markup: '{#if enabled}<div class="(display:block)"/>{:else}{#snippet fallback()}<div class="(display:none)"/>{/snippet}{@render fallback()}{/if}',
    classes: ["(display:block)", "(display:none)"]
  },
  {
    name: 'strings of expressions outside class attributes',
    markup: `{@const base = on ? 'fg-red' : 'fg-blue'}{#each ['p-1', 'p-2'] as item}<p title={x('m-1')} {...{ class: 'm-2' }} use:tip={{ class: 'm-3' }} onclick={() => set('m-4')}/>{/each}{@render row('m-5')}{x ? 'm-6' : ''}{#key 'm-7'}{/key}{#if y === 'm-8'}{/if}`,
    classes: ['fg-red', 'fg-blue', 'p-1', 'p-2', 'm-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6', 'm-7', 'm-8']
  },
  {
    name: 'object keys of class values',
    markup: `<p class={{ flex: on, 'fg-red': on, [name]: on }}/><p class={['grid', { hidden: on, 'p-1': on }]}/><Item class={{ block: on }} options={{ other: on }}/>`,
    classes: ['fg-red', 'flex', 'grid', 'p-1', 'hidden', 'block']
  },
  {
    name: 'text attributes of components',
    markup: '<Card class="p-1" titleClass="p-2 p-3" open/><svelte:component this={View} bodyClass="p-4"/>',
    classes: ['p-1', 'p-2', 'p-3', 'p-4']
  }
]

for (const { name, markup, classes } of cases) {
  test(`BH-0011 extracts ${name} without falling back to arbitrary source text`, async () => {
    const content = `<div data-ignore="not-a-class"/>${markup}`
    expect(() => parse(content)).not.toThrow()
    expect(await extractSvelteClasses('App.svelte', content)).toEqual(classes)
  })
}

test('typed Svelte expressions are parsed as TypeScript', async () => {
  const content = `<script lang="ts">let on: boolean</script>{#if on}{@const base: string = 'fg-red'}<p title={(on ? 'p-1' : 'p-2') as string} class={{ flex: on as boolean }}/>{/if}`
  expect(await extractSvelteClasses('App.svelte', content)).toEqual(['fg-red', 'p-1', 'p-2', 'flex'])
})

test('BH-0011 scanner emits classes from nested Svelte alternatives', async () => {
  const scanner = await new MasterCSSScanner({ manifest: defaultManifest as unknown as MasterCSSManifest, verbose: 0 }).init()
  try {
    await scanner.scanModule('App.svelte', cases[5].markup)
    for (const value of ["(display:block)", "(display:none)", "(display:grid)", "(display:inline)"]) {
      expect(scanner.validClasses.has(value)).toBe(true)
    }
    for (const declaration of ['display:block', 'display:none', 'display:grid', 'display:inline']) {
      expect(scanner.css.text).toContain(declaration)
    }
  } finally {
    await scanner.dispose()
  }
})
