import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { currentDirectives, findUncompiledDirective } from './uncompiled-directives'

test('every directive the compiler reads is reported when delivered CSS still contains it', async () => {
    const source = await readFile(new URL('../../crates/mastercss-lexer/src/directives.rs', import.meta.url), 'utf8')
    const list = source.match(/MASTER_CSS_DIRECTIVE_NAMES: &\[&str\] = &\[([^\]]+)\]/)?.[1]
    assert.ok(list)
    assert.deepEqual([...currentDirectives].sort(), [...list.matchAll(/"([\w-]+)"/g)].map(match => match[1]).sort())

    for (const name of [...currentDirectives, 'compose', 'light', 'dark', 'variant']) {
        for (const css of [`@${name} x;`, `.a{color:red}@${name} x;`, `.a{color:red;@${name} x;}`, `.a { @${name.toUpperCase()} x; }`]) {
            assert.equal(findUncompiledDirective(css), name, css)
        }
    }
})

test('native at-rules and recorded production CSS contain no directive', async () => {
    assert.equal(findUncompiledDirective('@layer theme;@media print{.a{color:red}}@container(width>1px){.b{color:red}}'), undefined)
    assert.equal(findUncompiledDirective('@theme-like x;.\\@dark{color:red}'), undefined)

    const snapshot = JSON.parse(await readFile(new URL('../tests/css-contract.snapshot.json', import.meta.url), 'utf8'))
    const segments = Object.values<string>(snapshot.cssSegments)
    assert.ok(segments.length)
    for (const css of segments) assert.equal(findUncompiledDirective(css), undefined, css.slice(0, 200))
})
