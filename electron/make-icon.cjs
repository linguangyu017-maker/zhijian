const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = Buffer.alloc(16 * images.length)
  let offset = 6 + entries.length
  const parts = [header, entries]
  images.forEach((image, index) => {
    const at = index * 16
    entries.writeUInt8(image.size >= 256 ? 0 : image.size, at)
    entries.writeUInt8(image.size >= 256 ? 0 : image.size, at + 1)
    entries.writeUInt16LE(1, at + 4)
    entries.writeUInt16LE(32, at + 6)
    entries.writeUInt32LE(image.png.length, at + 8)
    entries.writeUInt32LE(offset, at + 12)
    offset += image.png.length
    parts.push(image.png)
  })
  return Buffer.concat(parts)
}

const dir = path.join(__dirname, '..', 'build')
const renderer = path.join(__dirname, 'render-icon.ps1')
fs.mkdirSync(dir, { recursive: true })
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map((size) => {
  const pngPath = path.join(dir, `icon-${size}.png`)
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', renderer,
    '-Size', String(size),
    '-OutPath', pngPath,
  ], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `icon render failed at ${size}`)
  }
  return { size, png: fs.readFileSync(pngPath) }
})
fs.writeFileSync(path.join(dir, 'icon.ico'), ico(images))
fs.writeFileSync(path.join(dir, 'icon.png'), images[images.length - 1].png)
