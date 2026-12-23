import { test, vi } from 'vitest'
import { createProject, startClient } from './connection'
import { withFixture } from './setup'
import {
  MASTER_CSS_DIAGNOSTIC_VERSION,
  MasterCSSError
} from '@master/css-schema'

withFixture('basic', async (context) => {
  test('publishes exact directive diagnostics in CSS documents', async ({ expect }) => {
    const text = '.btn { @contents; }'
    const document = context.createDocument(text, { lang: 'css' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    const diagnostic = diagnostics[0]
    expect(diagnostics).toHaveLength(1)
    expect(diagnostic.code).toBe('CSS_DIRECTIVE_ERROR')
    expect(document.offsetAt(diagnostic.range.start)).toBe(text.indexOf('@contents'))
    expect(document.offsetAt(diagnostic.range.end)).toBe(text.indexOf('@contents') + '@contents'.length)

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })

  test('publishes exact directive diagnostics in SFC style blocks', async ({ expect }) => {
    const text = '<template><button>😀</button></template>\n<style>\n.btn { @contents; }\n</style>'
    const document = context.createDocument(text, { lang: 'vue' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    const diagnostic = diagnostics[0]
    expect(diagnostics).toHaveLength(1)
    expect(diagnostic.code).toBe('CSS_DIRECTIVE_ERROR')
    expect(document.offsetAt(diagnostic.range.start)).toBe(text.indexOf('@contents'))
    expect(document.offsetAt(diagnostic.range.end)).toBe(text.indexOf('@contents') + '@contents'.length)

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })

  test('locates SFC diagnostics after matching attribute text', async ({ expect }) => {
    const source = '.btn { @contents; }'
    const text = `<style data-source="${source}">${source}</style>`
    const document = context.createDocument(text, { lang: 'vue' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostic = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics[0]
    expect(diagnostic).toBeDefined()
    if (!diagnostic) throw new Error('Expected an SFC diagnostic.')
    expect(document.offsetAt(diagnostic.range.start)).toBe(text.lastIndexOf('@contents'))
    expect(document.offsetAt(diagnostic.range.end)).toBe(text.lastIndexOf('@contents') + '@contents'.length)

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })

  test('preserves UTF-16 offsets in Svelte style fragments', async ({ expect }) => {
    const text = '<script>const icon = "😀"</script>\n<style>\n.btn { @contents; }\n</style>'
    const document = context.createDocument(text, { lang: 'svelte' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    const diagnostic = diagnostics[0]
    expect(diagnostics).toHaveLength(1)
    expect(diagnostic.code).toBe('CSS_DIRECTIVE_ERROR')
    expect(document.offsetAt(diagnostic.range.start)).toBe(text.indexOf('@contents'))
    expect(document.offsetAt(diagnostic.range.end)).toBe(text.indexOf('@contents') + '@contents'.length)

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })

})

withFixture('missing-workspace', async (context) => {
  test('does not report manifest errors when discovery found no entries', async ({ expect }) => {
    const text = '.btn { @contents; }'
    const document = context.createDocument(text, { lang: 'css' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    expect(context.rootWorkspace?.planEntries).toEqual([])
    expect(context.rootWorkspace?.manifestErrors).toEqual([])
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].code).toBe('CSS_DIRECTIVE_ERROR')

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })
})

withFixture('invalid-manifest', async (context) => {
  test('publishes manifest loading diagnostics', async ({ expect }) => {
    const document = context.createDocument("<div class=\"(display:block)\"></div>", { lang: 'html' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)

    await context.server.onDidOpen({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].code).toBe('CSS_DIRECTIVE_ERROR')
    expect(diagnostics[0].message).toContain('Failed to load Master CSS manifest')

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })

  test('maps structured manifest diagnostics without parsing the error message', async ({ expect }) => {
    const document = context.createDocument("<div class=\"(display:block)\"></div>", { lang: 'html' })
    const sendDiagnostics = vi.spyOn(context.server.connection, 'sendDiagnostics').mockImplementation(() => undefined as any)
    await context.server.onDidOpen({ document })
    context.rootWorkspace!.manifestErrors = [
      new MasterCSSError({
        code: 'MANIFEST_FAILURE',
        domain: 'project',
        message: 'This message is intentionally not JSON.',
        diagnostics: [{
          version: MASTER_CSS_DIAGNOSTIC_VERSION,
          code: 'manifest-directive-error',
          domain: 'compiler',
          severity: 'warning',
          message: 'Invalid manifest directive.',
          notes: ['Review the manifest entry.']
        }]
      })
    ]

    await context.server.onDidChangeContent({ document })

    const diagnostics = sendDiagnostics.mock.calls.at(-1)?.[0].diagnostics || []
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]).toMatchObject({
      code: 'manifest-directive-error',
      severity: 2,
      message: 'Failed to load Master CSS manifest: Invalid manifest directive.'
    })
    expect(diagnostics[0].relatedInformation?.[0]?.message).toBe('Review the manifest entry.')

    await context.server.onDidClose({ document })
    sendDiagnostics.mockRestore()
  })
})

test('does not check preprocessor syntax with the CSS parser', async ({ expect }) => {
  using project = createProject({})
  using client = await startClient(project)
  const sources = {
    scss: [
      "// it's a comment\n.a { color: red }",
      '$x: 1px;\n.a { width: $x; &-b { color: red } }',
      '@mixin foo($a) { color: $a }\n.a { @include foo(red) }',
      '@mixin foo { color: red }',
      '@layer components { @mixin foo() { color: red } }',
      '%button { color: red }\n.a { @extend %button; font: { family: serif } }',
      '@utility card { @include foo($x); color: red }',
      '@utility card { $x: 1px; width: $x }',
      '@utility card { @if $x { color: red } @else { color: blue } }',
      '@theme { @each $name in a, b { --x-#{$name}: 1px; } }',
      '@theme { // size\n $x: 1px; --a: #{$x}; }',
      '@media #{$query} { .a { color: red } }',
      '@import "a", "b";',
      '@mixin foo { @apply --box; }\n@mixin --box { color: red }\n.a { @include foo; @apply --box; }',
      '@mixin --box { color: red }\n.a { @if $x { @apply --box; } @include wide { @apply --box; } }'
    ],
    less: [
      '.a { .mixin(); .other; color: red }',
      '@theme: 1px;\n@utility: 1px;\n@apply: 1px;\n.a { width: @theme }',
      '.m(@a) when (@a > 1) { color: red }',
      '@utility card { .mixin(); width: @size }',
      '@utility card { @size: 1px; width: @size }',
      '.a { &:extend(.b all); }'
    ]
  }
  for (const [language, contents] of Object.entries(sources)) {
    for (const [index, content] of contents.entries()) {
      const file = `${index}.${language}`
      await client.open(file, content)
      await client.open(`${file}.vue`, `<style lang="${language}">\n${content}\n</style>`)
      await client.colors(`${file}.vue`)
      expect(client.diagnostics(file).at(-1), content).toEqual([])
      expect(client.diagnostics(`${file}.vue`).at(-1), content).toEqual([])
    }
  }
})

test('reports Master CSS directive errors in preprocessor sources', async ({ expect }) => {
  using project = createProject({})
  using client = await startClient(project)
  const cases = [
    ['scss', '.btn { @contents; }', '@contents'],
    ['less', '.btn { @contents; }', '@contents'],
    ['scss', "// don't 😀\n$x: (\n  a: 1px\n);\n@mixin foo($a) { color: $a }\n.btn { width: $x; @contents; }", '@contents'],
    ['less', "// don't\n@size: 1px;\n.btn { width: @size; @contents; }", '@contents'],
    ['scss', "/* it's */ // it's\n@mixin foo { color: red }\n@theme { --a: 1px; color: red; }", 'color'],
    ['scss', '$x: 1px;\n.a { &-b { width: $x; margin: 1.5rem; @apply --missing; } }', '@apply'],
    ['scss', '@utility a_b { color: red }', '@utility'],
    ['scss', '.a { background: url(https://a.test/b.png) }\n.btn { @apply --missing; }', '@apply']
  ]
  for (const [index, [language, content, located]] of cases.entries()) {
    const vue = `<template>😀</template>\r\n<style lang="${language}">\n${content}\n</style>`
    for (const [file, text] of [[`${index}.${language}`, content], [`${index}.vue`, vue]]) {
      await client.open(file, text)
      await client.colors(file)
      const diagnostics = client.diagnostics(file).at(-1) ?? []
      expect(diagnostics.map(({ code }) => code), text).toEqual(['CSS_DIRECTIVE_ERROR'])
      const { start, end } = diagnostics[0].range
      expect(start.line, text).toBe(end.line)
      expect(text.split('\n')[start.line].slice(start.character, end.character), text).toBe(located)
    }
  }
})

test('publishes no diagnostics and answers no definition for excluded documents', async ({ expect }) => {
  using project = createProject({
    'index.css': "@import '@master/css';\n@utility card { color: red }",
    'vendor/a.html': '<div class="card"></div>',
    'a.html': '<div class="card"></div>'
  })
  using client = await startClient(project, { initializationOptions: { masterCSS: { exclude: ['**/vendor/**'] } } })
  for (const file of ['node_modules/x/a.css', 'vendor/a.css']) {
    await client.open(file, '@theme { color: red }')
    await client.change(file, '@theme { color: blue }')
    await client.colors(file)
    expect(client.diagnostics(file).length).toBeGreaterThan(0)
    expect(client.diagnostics(file).flat(), file).toEqual([])
  }
  await client.open('a.html')
  await client.open('vendor/a.html')
  expect(await client.definition('a.html', 0, 13)).toMatchObject({ uri: project.uri('index.css') })
  expect(await client.definition('vendor/a.html', 0, 13)).toBeNull()
})

test('accepts the definitions other project stylesheets provide', async ({ expect }) => {
  const entry = "@import '@master/css';\n@import './mixins.css';\n.a { @apply --x }\n@media (--big) { .b { color: red } }"
  using project = createProject({
    'index.css': entry,
    'mixins.css': '@mixin --x { color: red }\n@custom-media --big (width >= 900px);'
  })
  using client = await startClient(project)
  const component = (mixin: string) => `<!-- <style>.a { @apply --commented }</style> -->\n<style lang="css" title=">">.a { @apply ${mixin} }</style>`
  for (const [file, text, messages] of [
    ['index.css', entry, []],
    ['mixins.css', '@mixin --x { color: red }\n@custom-media --big (width >= 900px);', []],
    ['a.vue', component('--x'), []],
    ['b.vue', component('--missing'), ['Unknown mixin --missing']]
  ] as const) {
    await client.open(file, text)
    await client.colors(file)
    expect((client.diagnostics(file).at(-1) ?? []).map(({ message }) => message), file).toEqual(messages)
  }
})
