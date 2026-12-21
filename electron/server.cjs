const http = require('http')
const https = require('https')
const fs = require('fs')
const path = require('path')
const { handleShare } = require('./shares.cjs')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

const staticCache = new Map()

function startServer(distDir, shareDir) {
  const root = path.resolve(distDir)
  const shares = path.resolve(shareDir || path.join(root, 'shares'))
  void warmStaticCache(root)
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/notion')) {
      proxyNotion(req, res)
      return
    }
    if (req.url.startsWith('/api/share')) {
      void handleShare(shares, req, res)
      return
    }
    serveStatic(root, req, res)
  })

  return new Promise((resolve, reject) => {
    const first = 47321
    let port = first
    const onError = (error) => {
      if (error.code === 'EADDRINUSE' && port < first + 20) {
        port += 1
        server.listen(port, '127.0.0.1')
        return
      }
      reject(error)
    }
    server.on('error', onError)
    server.on('listening', () => {
      server.off('error', onError)
      resolve({ port, server })
    })
    server.listen(port, '127.0.0.1')
  })
}

function headersFor(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  const hashed = ext !== '.html' && ext !== '.json'
  return {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  }
}

function rememberStatic(filePath, body) {
  const entry = { headers: headersFor(filePath), body }
  staticCache.set(filePath, entry)
  return entry
}

function sendCached(res, entry) {
  res.writeHead(200, entry.headers)
  res.end(entry.body)
}

function warmStaticCache(root) {
  const indexPath = path.join(root, 'index.html')
  fs.readFile(indexPath, (error, body) => {
    if (!error) rememberStatic(indexPath, body)
  })
  const assetsDir = path.join(root, 'assets')
  fs.readdir(assetsDir, (error, names) => {
    if (error || !names) return
    for (const name of names) {
      const filePath = path.join(assetsDir, name)
      fs.readFile(filePath, (readError, body) => {
        if (!readError) rememberStatic(filePath, body)
      })
    }
  })
}

function serveStatic(root, req, res) {
  let pathname = '/'
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  const fallback = path.join(root, 'index.html')
  const requested = pathname === '/' ? fallback : path.resolve(root, '.' + pathname)
  const inside = requested === root || requested.startsWith(root + path.sep)
  sendStatic(inside ? requested : fallback, fallback, res)
}

function sendStatic(filePath, fallback, res) {
  const cached = staticCache.get(filePath)
  if (cached) {
    sendCached(res, cached)
    return
  }
  fs.readFile(filePath, (error, body) => {
    if (error) {
      if (filePath !== fallback) {
        sendStatic(fallback, fallback, res)
        return
      }
      res.writeHead(404)
      res.end('纸间没有找到这个文件')
      return
    }
    sendCached(res, rememberStatic(filePath, body))
  })
}

function proxyNotion(req, res) {
  const target = new URL(req.url.replace(/^\/api\/notion/, ''), 'https://api.notion.com')
  const headers = {
    'Notion-Version': req.headers['notion-version'] || '2022-06-28',
  }
  if (req.headers.authorization) headers.Authorization = req.headers.authorization
  if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type']

  const proxy = https.request(target, { method: req.method, headers }, (upstream) => {
    res.writeHead(upstream.statusCode || 502, {
      'Content-Type': upstream.headers['content-type'] || 'application/json; charset=utf-8',
    })
    upstream.pipe(res)
  })
  proxy.on('error', () => {
    if (res.headersSent) return
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ message: '连不上 Notion。检查一下网络后再试。' }))
  })
  req.pipe(proxy)
}

module.exports = { startServer }
