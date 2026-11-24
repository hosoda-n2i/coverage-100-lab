// Serves a built app (dist/) and the scaffold API on one port, for the acceptance tests.
//
//   node serve.mjs --dist <path-to-dist> [--port 0] [--server <path-to-server/index.js>]
//
// Prints "listening <port>" once ready. Test-only control endpoint (not part of the app):
//   POST /__control/reset  body: { tasks, members, now }  replaces the API data.
//   `now` (ISO string) fixes the clock used for createdAt; each new task gets +1 ms.

import { createReadStream } from 'node:fs'
import { lstat, realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const here = path.dirname(fileURLToPath(import.meta.url))
const { values } = parseArgs({
  options: {
    dist: { type: 'string' },
    port: { type: 'string', default: '0' },
    server: { type: 'string', default: path.join(here, '..', 'scaffold', 'server', 'index.js') },
  },
})
if (!values.dist) {
  console.error('usage: node serve.mjs --dist <dir> [--port <n>] [--server <file>]')
  process.exit(2)
}
const distDir = path.resolve(values.dist)
const realDistDir = await realpath(distDir)
const { createApiHandler } = await import(pathToFileURL(path.resolve(values.server)).href)

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function makeApi(data = {}) {
  const base = data.now ? Date.parse(data.now) : null
  let tick = 0
  return createApiHandler({
    tasks: data.tasks ?? [],
    members: data.members ?? [],
    now: base === null ? undefined : () => new Date(base + tick++),
  })
}

let api = makeApi()

async function readJson(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

function inside(dir, p) {
  return p === dir || p.startsWith(dir + path.sep)
}

// The real path of a file in dist/, or null when it is missing or resolves outside dist/
// (dist/ is built in a VM and may contain symbolic links).
async function realFileInDist(p) {
  try {
    let real = await realpath(p)
    if (!inside(realDistDir, real)) return null
    if ((await stat(real)).isDirectory()) {
      real = await realpath(path.join(real, 'index.html'))
      if (!inside(realDistDir, real)) return null
    }
    return (await stat(real)).isFile() ? real : null
  } catch {
    return null
  }
}

async function serveStatic(req, res, pathname) {
  const requested = path.join(distDir, decodeURIComponent(pathname))
  if (!inside(distDir, requested)) {
    res.statusCode = 403
    return res.end()
  }
  let file = await realFileInDist(requested)
  if (file === null) {
    // Single page app: unknown paths without an extension get index.html.
    // A path that exists but resolves outside dist/ is a 404 as well.
    let exists = true
    try {
      await lstat(requested)
    } catch {
      exists = false
    }
    if (exists || path.extname(pathname) !== '') {
      res.statusCode = 404
      return res.end('not found')
    }
    file = await realFileInDist(path.join(distDir, 'index.html'))
    if (file === null) {
      res.statusCode = 404
      return res.end('not found')
    }
  }
  res.statusCode = 200
  res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
  res.setHeader('Cache-Control', 'no-store')
  createReadStream(file).pipe(res)
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (pathname === '/__control/reset' && req.method === 'POST') {
      api = makeApi(await readJson(req))
      res.statusCode = 204
      return res.end()
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) return api(req, res)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405
      return res.end()
    }
    await serveStatic(req, res, pathname)
  } catch (error) {
    res.statusCode = 500
    res.end(String(error))
  }
})

server.listen(Number(values.port), '127.0.0.1', () => {
  console.log(`listening ${server.address().port}`)
})
