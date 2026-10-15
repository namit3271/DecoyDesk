const fs = require('fs')
const path = require('path')
const { net, protocol } = require('electron')
const { pathToFileURL } = require('url')

const SCHEME = 'decoydesk'
const HOST = 'app'
const DIST_DIR = path.resolve(__dirname, '..', 'client', 'dist')
const API_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'])
const STATIC_METHODS = new Set(['GET', 'HEAD'])

// Register before app readiness so Chromium treats the local app as a secure,
// standard origin instead of the opaque `file://` origin (`null`).
function registerPrivilegedScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
      },
    },
  ])
}

function getApiOrigin() {
  const port = Number(process.env.PORT) || 5000
  const configured = process.env.DECOYDESK_API_URL || 'http://127.0.0.1:' + port
  const apiUrl = new URL(configured)
  const hostname = apiUrl.hostname.replace(/^\[|\]$/g, '')

  if (
    !['http:', 'https:'].includes(apiUrl.protocol) ||
    !['127.0.0.1', 'localhost', '::1'].includes(hostname)
  ) {
    throw new Error('DecoyDesk desktop API proxy must target loopback only')
  }

  return apiUrl.origin
}

async function proxyApiRequest(request, url) {
  if (!API_METHODS.has(request.method)) {
    return new Response('Method not allowed', { status: 405 })
  }

  const targetUrl = new URL(url.pathname + url.search, getApiOrigin())
  const headers = new Headers(request.headers)

  // The main-process proxy removes browser-origin and hop-by-hop headers. The
  // renderer sees a same-origin response; the backend still enforces sessions/RBAC.
  for (const header of [
    'origin',
    'host',
    'content-length',
    'referer',
    'connection',
    'keep-alive',
    'proxy-connection',
    'transfer-encoding',
    'upgrade',
    'te',
    'trailer',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-dest',
  ]) {
    headers.delete(header)
  }

  const body = STATIC_METHODS.has(request.method)
    ? undefined
    : await request.arrayBuffer()

  const upstreamRequest = new Request(targetUrl.href, {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
  })

  try {
    return await net.fetch(upstreamRequest)
  } catch {
    return new Response(JSON.stringify({ message: 'DecoyDesk backend is unavailable' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  }
}

async function registerProtocolHandler() {
  await protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url)

    if (url.hostname !== HOST) {
      return new Response('Not found', { status: 404 })
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return proxyApiRequest(request, url)
    }

    if (!STATIC_METHODS.has(request.method)) {
      return new Response('Method not allowed', { status: 405 })
    }

    let pathname
    try {
      pathname = decodeURIComponent(url.pathname || '/')
    } catch {
      return new Response('Invalid path', { status: 400 })
    }

    if (pathname === '/') pathname = '/index.html'

    const targetPath = path.resolve(DIST_DIR, '.' + pathname)
    const relativePath = path.relative(DIST_DIR, targetPath)

    if (
      relativePath === '..' ||
      relativePath.startsWith('..' + path.sep) ||
      path.isAbsolute(relativePath)
    ) {
      return new Response('Forbidden', { status: 403 })
    }

    try {
      if (!fs.statSync(targetPath).isFile()) {
        return new Response('Not found', { status: 404 })
      }
    } catch {
      return new Response('Not found', { status: 404 })
    }

    return net.fetch(pathToFileURL(targetPath).href)
  })
}

module.exports = {
  registerPrivilegedScheme,
  registerProtocolHandler,
}
