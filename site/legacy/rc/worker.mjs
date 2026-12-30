import routes from './routes.json' with { type: 'json' }

// The RC installation is retired. Only URLs with known successors can move.
// A Location without a fragment lets the browser retain the incoming fragment.
export function destination(url) {
  const path = url.pathname.replace(/\/$/, '').replace(/\.html$/, '')
  const locale = path.match(/^\/(en|tw|ja|ko|cn|th)(?=\/|$)/)?.[1]
  const key = (locale ? path.slice(locale.length + 1) : path) || '/'
  if (!Object.hasOwn(routes, key)) return
  const prefix = locale && locale !== 'en' ? '/' + locale : ''
  const target = new URL('https://css.master.co' + prefix + (key === '/' ? '' : routes[key]))
  target.search = url.search
  return target.href
}

export default {
  fetch(request) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    const url = new URL(request.url)
    const body = text => request.method === 'HEAD' ? null : text
    if (url.pathname === '/robots.txt') return new Response(body('User-agent: *\nAllow: /\n'), { headers: { 'Content-Type': 'text/plain' } })
    const location = destination(url)
    if (location) return new Response(null, { status: 301, headers: { Location: location, 'Cache-Control': 'public, max-age=3600' } })
    return new Response(body('This archived URL has no current equivalent.'), { status: 404, headers: { 'X-Robots-Tag': 'noindex' } })
  }
}
