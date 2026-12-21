import type { ImageItem, Point, VideoItem } from './types'

const MAX_EDGE = 2000
const KEEP_ORIGINAL = 1_800_000
const MAX_VIDEO = 40 * 1024 * 1024

export type PlacedMedia = ImageItem | VideoItem
export type MediaFailure = 'big' | 'video' | 'image'

export function fitImageSize(width: number, height: number, maxW = 520, maxH = 400) {
  const scale = Math.min(1, maxW / Math.max(1, width), maxH / Math.max(1, height))
  return {
    w: Math.max(48, Math.round(width * scale)),
    h: Math.max(48, Math.round(height * scale)),
  }
}

export async function imageItemFromFile(file: File, at: Point, id: string, z: number): Promise<ImageItem | null> {
  const loaded = await loadImageFile(file)
  if (!loaded) return null
  const box = fitImageSize(loaded.width, loaded.height)
  return {
    id,
    type: 'image',
    x: Math.round(at.x - box.w / 2),
    y: Math.round(at.y - box.h / 2),
    w: box.w,
    h: box.h,
    z,
    src: loaded.src,
    name: (file.name || (isGif(file) ? '动图' : '图片')).slice(0, 80),
  }
}

export async function mediaItemFromFile(file: File, at: Point, id: string, z: number): Promise<{ item: PlacedMedia } | { error: MediaFailure }> {
  if (isVideo(file)) {
    if (file.size > MAX_VIDEO) return { error: 'big' }
    const loaded = await loadVideoFile(file)
    if (!loaded) return { error: 'video' }
    const box = fitImageSize(loaded.width, loaded.height, 640, 400)
    const item: VideoItem = {
      id,
      type: 'video',
      x: Math.round(at.x - box.w / 2),
      y: Math.round(at.y - box.h / 2),
      w: box.w,
      h: box.h,
      z,
      src: loaded.src,
      poster: loaded.poster,
      name: (file.name || '视频').slice(0, 80),
    }
    return { item }
  }
  const item = await imageItemFromFile(file, at, id, z)
  if (!item) return { error: 'image' }
  return { item }
}

export function isGif(file: File) {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name)
}

export function isVideo(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(file.name)
}

function isImage(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.name)
}

export function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return []
  const files: File[] = []
  for (const item of data.items) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (file && (isImage(file) || isVideo(file))) files.push(file)
  }
  if (files.length) return files
  return [...data.files].filter((file) => isImage(file) || isVideo(file))
}

export function filesFromDrop(data: DataTransfer): File[] {
  return [...data.files].filter((file) => isImage(file) || isVideo(file))
}

function loadImageFile(file: File): Promise<{ src: string; width: number; height: number } | null> {
  if (!isImage(file)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const width = img.naturalWidth || img.width
      const height = img.naturalHeight || img.height
      if (!width || !height) {
        URL.revokeObjectURL(url)
        resolve(null)
        return
      }
      const keep = file.size <= KEEP_ORIGINAL && width <= MAX_EDGE && height <= MAX_EDGE
      const gif = isGif(file)
      if (keep || gif || file.type === 'image/svg+xml') {
        URL.revokeObjectURL(url)
        readDataUrl(file).then((src) => {
          if (!src) {
            resolve(null)
            return
          }
          const payload = src.split(',')[1]
          const fixed = gif && payload && !src.startsWith('data:image/gif') ? `data:image/gif;base64,${payload}` : src
          resolve({ src: fixed, width, height })
        })
        return
      }
      const scale = Math.min(1, MAX_EDGE / width, MAX_EDGE / height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(url)
        resolve(null)
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      const png = file.type === 'image/png' || file.type === 'image/webp'
      resolve({
        src: png ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86),
        width,
        height,
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    img.src = url
  })
}

function readDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

function videoMime(file: File) {
  if (file.type.startsWith('video/')) return file.type
  if (/\.webm$/i.test(file.name)) return 'video/webm'
  if (/\.ogv$|\.ogg$/i.test(file.name)) return 'video/ogg'
  if (/\.mov$/i.test(file.name)) return 'video/quicktime'
  return 'video/mp4'
}

function loadVideoFile(file: File): Promise<{ src: string; poster: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let settled = false
    const finish = (value: { src: string; poster: string; width: number; height: number } | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 8000)
    const capture = () => {
      const width = video.videoWidth || 640
      const height = video.videoHeight || 360
      const scale = Math.min(1, 1280 / width, 720 / height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const ctx = canvas.getContext('2d')
      let poster = ''
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        poster = canvas.toDataURL('image/jpeg', 0.8)
      }
      readDataUrl(file).then((raw) => {
        const payload = raw?.split(',')[1]
        if (!payload) {
          finish(null)
          return
        }
        const src = raw!.startsWith('data:video/') ? raw! : `data:${videoMime(file)};base64,${payload}`
        finish({ src, poster: poster || blankPoster(), width, height })
      })
    }
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.onloadeddata = () => {
      const skip = Number.isFinite(video.duration) && video.duration > 0.15 ? Math.min(0.2, video.duration / 2) : 0
      if (skip > 0) {
        video.onseeked = () => capture()
        video.currentTime = skip
        return
      }
      capture()
    }
    video.onerror = () => finish(null)
    video.src = url
  })
}

function blankPoster() {
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 9
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#221E1A'
    ctx.fillRect(0, 0, 16, 9)
  }
  return canvas.toDataURL('image/jpeg', 0.8)
}
