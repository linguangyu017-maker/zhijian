const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ID_RE = /^[a-z0-9]{8,32}$/i
const LIMIT = 40_000_000

function sharePath(dir, id) {
  if (!ID_RE.test(id)) return null
  const file = path.resolve(dir, `${id}.json`)
  const root = path.resolve(dir)
  if (file !== root && !file.startsWith(root + path.sep)) return null
  return file
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('这张白板太大了，没能分享'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

async function handleShare(dir, req, res) {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'POST' && url.pathname === '/api/share') {
      const text = await readBody(req, LIMIT)
      let data = null
      try {
        data = JSON.parse(text)
      } catch {
        data = null
      }
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
        send(res, 400, JSON.stringify({ message: '这个内容不是纸间的白板' }))
        return
      }
      fs.mkdirSync(dir, { recursive: true })
      const id = crypto.randomBytes(8).toString('hex')
      const file = sharePath(dir, id)
      if (!file) {
        send(res, 500, JSON.stringify({ message: '没有分享成功' }))
        return
      }
      fs.writeFileSync(file, text)
      send(res, 200, JSON.stringify({ id }))
      return
    }
    const match = url.pathname.match(/^\/api\/share\/([a-z0-9]{8,32})$/i)
    if (req.method === 'GET' && match) {
      const file = sharePath(dir, match[1])
      if (!file || !fs.existsSync(file)) {
        send(res, 404, JSON.stringify({ message: '这个本地链接已经失效' }))
        return
      }
      send(res, 200, fs.readFileSync(file, 'utf8'))
      return
    }
    send(res, 404, JSON.stringify({ message: '没有这个分享' }))
  } catch (error) {
    const message = error instanceof Error ? error.message : '没有分享成功'
    send(res, 500, JSON.stringify({ message }))
  }
}

module.exports = { handleShare }
