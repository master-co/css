import { expect, test, vi } from 'vitest'
import { TextDocument } from 'vscode-languageserver-textdocument'
import { createToolingSessionSync } from '@master/css-tooling/node'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { MasterCSSLanguageService } from '../src/core'

test('document features share analysis until the document or effective settings change', async () => {
  const session = createToolingSessionSync({ manifest: defaultManifestJSON as unknown as MasterCSSManifest })
  const service = new MasterCSSLanguageService({ embeddedSyntaxHighlighting: 'always', classAttributes: ['data-css'] }, { session })
  const analyze = vi.spyOn(session, 'analyzeDocument')
  const document = TextDocument.create('file:///cache.html', 'html', 1, '<div class="fg-red" data-next="(display:block)"/>')
  const position = document.positionAt(14)
  try {
    expect(service.getClassPosition(document, position)?.token).toBe('fg-red')
    service.getClassContextPositions(document, position)
    service.renderSemanticTokens(document)
    service.renderSemanticTokensAtPosition(document, position)
    service.inspectSyntax(document, position)
    await service.renderSyntaxColors(document)
    expect(analyze).toHaveBeenCalledTimes(1)

    service.settings.classAttributes?.push('data-next')
    expect(service.getClassPositions(document).map(({ token }) => token)).toContain("(display:block)")
    expect(analyze).toHaveBeenCalledTimes(2)
    TextDocument.update(document, [{ text: "<div class=\"(display:flex)\"/>" }], 2)
    expect(service.getClassPositions(document).map(({ token }) => token)).toEqual(["(display:flex)"])
    expect(analyze).toHaveBeenCalledTimes(3)
    const replacement = TextDocument.create(document.uri, 'html', 2, "<div class=\"(display:none)\"/>")
    expect(service.getClassPositions(replacement).map(({ token }) => token)).toEqual(["(display:none)"])
    expect(analyze).toHaveBeenCalledTimes(4)
  } finally {
    service.dispose()
  }
  expect(() => service.getClassPositions(document)).toThrow()
})

test('classAttributeBindings disables a binding or adds one', () => {
  const session = createToolingSessionSync({ manifest: defaultManifestJSON as unknown as MasterCSSManifest })
  const source = '<p :class="[\'block\']" x-look="[\'flex\']"></p>'
  const document = TextDocument.create('file:///bindings.vue', 'vue', 1, source)
  const tokens = (classAttributeBindings?: Record<string, [string, string] | false>) => {
    const service = new MasterCSSLanguageService(classAttributeBindings ? { classAttributeBindings } : {}, { session })
    return service.getClassPositions(document).map(({ token }) => token)
  }
  expect(tokens()).toEqual(['block'])
  expect(tokens({ ':class': false })).toEqual([])
  expect(tokens({ 'x-look': ['"', '"'] })).toEqual(['block', 'flex'])
  expect(tokens({ ':class': ['"', '"'] })).toEqual(['block'])
  session.dispose()
})
