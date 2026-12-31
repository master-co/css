import { describe, expect, it, vi } from 'vitest'
import { createMasterCSSMiddleware, renderResponse } from '../src/server'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import { MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID } from '@master/css-schema/hydration-manifest'
import type { MasterCSSManifest } from '@master/css-schema/manifest'

const defaultManifest = defaultManifestJSON as unknown as MasterCSSManifest

describe('Astro server middleware', () => {
  it('renders Master CSS into HTML responses', async () => {
    const middleware = createMasterCSSMiddleware(defaultManifest)
    const response = await middleware({} as never, vi.fn(async () => {
      return new Response(
        "<html><head></head><body><div class=\"(display:block)\"></div></body></html>",
        {
          headers: {
            'content-length': '999',
            'content-type': 'text/html; charset=utf-8'
          }
        }
      )
    }) as never) as Response

    const html = await response.text()

    expect(response.headers.get('content-length')).toBeNull()
    expect(html).toContain('<style id="master-css">')
    expect(html).toContain(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`)
    expect(html.match(new RegExp(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`, 'g'))?.length).toBe(1)
    expect(html).toContain(".\\(display\\:block\\){display:block}")
  })

  it('keeps middleware page output isolated across responses', async () => {
    const middleware = createMasterCSSMiddleware(defaultManifest)
    const renderHTML = async (html: string) => {
      const response = await middleware({} as never, vi.fn(async () => new Response(html, {
        headers: { 'content-type': 'text/html' }
      })) as never) as Response
      return response.text()
    }

    const first = await renderHTML('<html><head></head><body><div class="fg-red"></div></body></html>')
    const second = await renderHTML('<html><head></head><body><div class="fg-blue"></div></body></html>')

    expect(first).toContain('.fg-red')
    expect(first).not.toContain('.fg-blue')
    expect(second).toContain('.fg-blue')
    expect(second).not.toContain('.fg-red')
  })

  it('does not duplicate globals already emitted by Astro stylesheets', async () => {
    const manifest = structuredClone(defaultManifest)
    manifest.variables ||= {}
    manifest.variables.color ||= []
    manifest.variables.color.push({ key: 'host', values: [{ path: [':root,:host'], value: '#123456' }] })
    const middleware = createMasterCSSMiddleware(manifest, {
      variables: { 'color-host': 1 }
    })
    const response = await middleware({} as never, vi.fn(async () => new Response(
      '<html><head></head><body><div class="fg-host"></div></body></html>',
      { headers: { 'content-type': 'text/html' } }
    )) as never) as Response
    const html = await response.text()

    expect(html).toContain('.fg-host')
    expect(html).not.toContain('--color-host:')
  })

  it('gives its style element the nonce of the page\'s policy', async () => {
    const middleware = createMasterCSSMiddleware(defaultManifest)
    const response = await middleware({} as never, vi.fn(async () => new Response('<html><head></head><body class="block"></body></html>', {
      headers: { 'content-type': 'text/html', 'content-security-policy': 'script-src \'self\' \'nonce-a+b/c=\'; style-src \'nonce-a+b/c=\'' }
    })) as never) as Response

    expect(await response.text()).toContain('<style id="master-css" nonce="a+b/c=">')
  })

  it('does not consume non-HTML responses', async () => {
    const response = new Response('{"ok":true}', {
      headers: {
        'content-type': 'application/json'
      }
    })

    expect(await renderResponse(response, defaultManifest)).toBe(response)
    expect(await response.text()).toBe('{"ok":true}')
  })

  it('does not transform bodyless statuses', async () => {
    const response = new Response(null, {
      headers: {
        'content-type': 'text/html'
      },
      status: 304
    })

    expect(await renderResponse(response, defaultManifest)).toBe(response)
  })
})

describe('Astro server middleware with `stream`', () => {
  const render = async (context: object, chunks: ReadableStream<Uint8Array>) => {
    const middleware = createMasterCSSMiddleware(defaultManifest, {}, false, true)
    return await middleware(context as never, vi.fn(async () => new Response(chunks, {
      headers: { 'content-length': '999', 'content-type': 'text/html' }
    })) as never) as Response
  }

  it('sends each part of an on-demand page with its CSS before the next one exists', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const response = await render({ isPrerendered: false }, new ReadableStream({ start: (value) => { controller = value } }))
    const reader = response.body!.pipeThrough(new TextDecoderStream() as never).getReader() as ReadableStreamDefaultReader<string>
    const encoder = new TextEncoder()
    controller.enqueue(encoder.encode('<html><head></head><body><p class="(top:3px)">a</p>'))
    const first = (await reader.read()).value!
    expect(first).toContain('{top:3px}')
    expect(first).toContain('>a</p>')
    controller.enqueue(encoder.encode('<p class="(left:4px)">b</p></body></html>'))
    controller.close()
    let rest = ''
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += part.value
    expect(rest).toContain('{left:4px}')
    expect(response.headers.get('content-length')).toBeNull()
  })

  it('gives its elements the nonce of the page\'s policy', async () => {
    const middleware = createMasterCSSMiddleware(defaultManifest, {}, false, true)
    const response = await middleware({ isPrerendered: false } as never, vi.fn(async () => new Response('<head></head><p class="block">a</p>', {
      headers: { 'content-type': 'text/html', 'content-security-policy': 'script-src \'self\' \'nonce-a+b/c=\'; style-src \'nonce-a+b/c=\'' }
    })) as never) as Response
    expect(await response.text()).toContain('<style nonce="a+b/c=" data-master-css>')
  })

  it('keeps one stylesheet in pages rendered at build time', async () => {
    const page = '<html><head></head><body><p class="(top:3px)">a</p></body></html>'
    const html = await (await render({ isPrerendered: true }, new Response(page).body!)).text()
    expect(html.match(/<style\b/g)).toHaveLength(1)
    expect(html).toContain('<style id="master-css">')
  })
})
