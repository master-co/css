import invalid from '../src/rules/no-invalid-classes'
import sort from '../src/rules/sort-classes'
import { createTester, jsxTester } from './testers'

const vue = { parser: await import('vue-eslint-parser') }
const svelte = { parser: await import('svelte-eslint-parser') }
const angular = { parser: await import('@angular-eslint/template-parser') }
const typescript = { parser: await import('@typescript-eslint/parser'), parserOptions: { ecmaFeatures: { jsx: true } } }
const strict = [{ disallowUnknownClass: true }] as const

jsxTester.run('empty class lists hold no class', invalid, {
  valid: [
    { code: '<p className={x ? \'flex\' : \'\'} />', options: strict },
    { code: "clsx('', x && 'flex', ' ')", options: strict },
    { code: "cva('flex', { variants: { on: { true: 'block', false: '' } } })", options: strict },
    { code: '<template><p class="" :class="x ? \'flex\' : \'\'" /></template>', options: strict, filename: 'a.vue', languageOptions: vue },
    { code: '<p class="" />', options: strict, filename: 'a.svelte', languageOptions: svelte },
    { code: '<p class=""></p>', options: strict, languageOptions: angular },
    // A bare attribute has no value at all.
    { code: '<p class></p>', options: strict, languageOptions: angular },
    { code: '<template><p class /></template>', options: strict, filename: 'a.vue', languageOptions: vue }
  ],
  // A no-break space separates nothing in HTML: it is a class name.
  invalid: [{ code: "clsx('\\u00a0')", options: strict, errors: [{ messageId: 'disallowUnknownClass' }] }]
})

const encoded = 'class="block&gt;li (content:&quot;a&quot;)"'
jsxTester.run('character references in attributes are decoded', invalid, {
  valid: [
    { code: `<p ${encoded} />`, options: strict },
    { code: `<template><p ${encoded} /></template>`, options: strict, filename: 'a.vue', languageOptions: vue },
    { code: `<p ${encoded}></p>`, options: strict, filename: 'a.svelte', languageOptions: svelte },
    { code: `<p ${encoded}></p>`, options: strict, languageOptions: angular }
  ],
  invalid: [
    {
      code: '<p class="block&gt;li un&amp;known flex" />',
      options: strict,
      errors: [{ messageId: 'disallowUnknownClass', column: 23, endColumn: 35 }]
    }
  ]
})

const unsorted = 'class="p-md (content:&quot;&amp;&quot;) flex"'
const sorted = 'class="flex p-md (content:&#34;&amp;&#34;)"'
const order = [{ messageId: 'invalidClassOrder' }] as const
jsxTester.run('fixes encode the attribute again', sort, {
  valid: [],
  invalid: [
    { code: `<p ${unsorted} />`, output: `<p ${sorted} />`, errors: order },
    { code: `<template><p ${unsorted} /></template>`, output: `<template><p ${sorted} /></template>`, errors: order, filename: 'a.vue', languageOptions: vue },
    { code: `<p ${unsorted}></p>`, output: `<p ${sorted}></p>`, errors: order, filename: 'a.svelte', languageOptions: svelte },
    { code: `<p ${unsorted}></p>`, output: `<p ${sorted}></p>`, errors: order, languageOptions: angular }
  ]
})

jsxTester.run('fixes keep characters that need no escape', sort, {
  valid: [],
  invalid: [
    { code: '<p className={"p-md (content:\'🎉\') flex"} />', output: '<p className={"flex p-md (content:\'🎉\')"} />', errors: order },
    {
      code: '<template><p :class="`p-md (content:\'🎉\') flex`" /></template>',
      output: '<template><p :class="`flex p-md (content:\'🎉\')`" /></template>',
      errors: order, filename: 'a.vue', languageOptions: vue
    }
  ]
})

jsxTester.run('variant names are not classes', invalid, {
  valid: [
    { code: 'cva("flex", { variants: { size: { "2xl": `p-md`, "3xl": on ? "p-lg" : "p-sm", "4xl": twMerge("p-md"), "true": null } } })', options: strict },
    { code: 'const x = clsx({ "flex p-md": a && b, "block": a === b, "hidden": isHidden() })', options: strict }
  ],
  invalid: [
    { code: 'clsx({ "unknown-a": a && b, "unknown-b": check() })', options: strict, errors: [{ messageId: 'disallowUnknownClass' }, { messageId: 'disallowUnknownClass' }] },
    { code: 'cva("flex", { variants: { size: { "2xl": on ? `unknown-a` : "unknown-b" } } })', options: strict, errors: [{ messageId: 'disallowUnknownClass' }, { messageId: 'disallowUnknownClass' }] },
    { code: 'clsx([...(on ? ["unknown-a"] : [])], own || "unknown-b")', options: strict, errors: [{ messageId: 'disallowUnknownClass' }, { messageId: 'disallowUnknownClass' }] }
  ]
})

createTester({ languageOptions: typescript }).run('type assertions do not hide class lists', sort, {
  valid: [],
  invalid: [
    { code: 'cva("flex", { variants: { size: { sm: "p-md flex" as const } } } satisfies Config)', output: 'cva("flex", { variants: { size: { sm: "flex p-md" as const } } } satisfies Config)', errors: order }
  ]
})
