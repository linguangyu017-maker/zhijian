import { itemBounds, toLocal } from './geometry'
import { fitTextItem, uid } from './model'
import type { Item, PathItem, Point, TextItem } from './types'

const TEXT_FONT = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif'
let measure: CanvasRenderingContext2D | null = null

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function dist(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function segmentTimes(a: Point, b: Point, center: Point, radius: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const fx = a.x - center.x
  const fy = a.y - center.y
  const A = dx * dx + dy * dy
  if (A < 1e-8) return []
  const B = 2 * (fx * dx + fy * dy)
  const C = fx * fx + fy * fy - radius * radius
  const disc = B * B - 4 * A * C
  if (disc < 0) return []
  const root = Math.sqrt(disc)
  return [(-B - root) / (2 * A), (-B + root) / (2 * A)].filter((t) => t > 0.0001 && t < 0.9999).sort((m, n) => m - n)
}

function circleHitsRect(center: Point, radius: number, rect: { x: number; y: number; w: number; h: number }) {
  const x = Math.max(rect.x, Math.min(center.x, rect.x + rect.w))
  const y = Math.max(rect.y, Math.min(center.y, rect.y + rect.h))
  return (center.x - x) ** 2 + (center.y - y) ** 2 <= radius * radius
}

function near(item: Item, center: Point, pad: number) {
  const box = itemBounds(item)
  return center.x >= box.x - pad && center.x <= box.x + box.w + pad && center.y >= box.y - pad && center.y <= box.y + box.h + pad
}

function pathBox(points: Point[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

function cutStroke(points: Point[], center: Point, radius: number) {
  const runs: Point[][] = []
  let run: Point[] = []
  const flush = () => {
    if (run.length >= 2) {
      let length = 0
      for (let i = 1; i < run.length; i++) length += dist(run[i - 1], run[i])
      if (length >= 1.2) runs.push(run)
    }
    run = []
  }
  const push = (point: Point) => {
    const last = run[run.length - 1]
    if (!last || dist(last, point) > 0.2) run.push(point)
  }

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const times = segmentTimes(a, b, center, radius)
    const aInside = dist(a, center) <= radius
    if (!times.length) {
      if (!aInside) {
        push(a)
        if (i === points.length - 2 && dist(b, center) > radius) push(b)
      }
      continue
    }
    let outside = !aInside
    if (outside) push(a)
    for (const t of times) {
      const point = lerp(a, b, t)
      if (outside) {
        push(point)
        flush()
        outside = false
      } else {
        outside = true
        push(point)
      }
    }
    if (outside) push(b)
  }
  flush()
  return runs
}

function splitPath(item: PathItem, center: Point, radius: number): PathItem[] {
  const reach = radius + item.strokeWidth / 2
  const runs = cutStroke(item.points, center, reach)
  return runs.map((points, index) => {
    const box = pathBox(points)
    return {
      ...item,
      ...box,
      id: index === 0 ? item.id : uid(),
      points,
    }
  })
}

function rubText(item: TextItem, center: Point, radius: number): TextItem | null {
  center = toLocal(item, center)
  const display = item.fontSize >= 36
  const lineHeight = item.fontSize * (display ? 1.12 : 1.35)
  const tracking = display ? -0.045 * item.fontSize : 0
  if (!measure && typeof document !== 'undefined') measure = document.createElement('canvas').getContext('2d')
  if (measure) measure.font = `${display ? 600 : 500} ${item.fontSize}px ${TEXT_FONT}`
  const lines = item.text.split('\n')
  const block = lines.length * lineHeight
  let originY = item.y
  if (item.alignY === 'middle') originY += Math.max(0, (item.h - block) / 2)
  if (item.alignY === 'bottom') originY += Math.max(0, item.h - block)
  let changed = false
  const next = lines.map((line, index) => {
    const glyphs = [...line].map((ch) => ({ ch, width: measure ? measure.measureText(ch).width : item.fontSize }))
    const content = glyphs.reduce((sum, glyph, glyphIndex) => sum + glyph.width + (glyphIndex ? tracking : 0), 0)
    let x = item.x
    if (item.alignX === 'center') x = item.x + (item.w - content) / 2
    if (item.alignX === 'right') x = item.x + item.w - content
    let kept = ''
    for (const glyph of glyphs) {
      const rect = { x, y: originY + index * lineHeight, w: Math.max(glyph.width, 1), h: lineHeight }
      if (circleHitsRect(center, radius, rect)) changed = true
      else kept += glyph.ch
      x += glyph.width + tracking
    }
    return kept
  })
  if (!changed) return item
  if (!next.some((line) => line.trim())) return null
  return fitTextItem({ ...item, text: next.join('\n') })
}

function rubOnce(items: Item[], center: Point, radius: number) {
  const next: Item[] = []
  let changed = false
  for (const item of items) {
    if (item.locked) {
      next.push(item)
      continue
    }
    if (item.type === 'path') {
      if (!near(item, center, radius + item.strokeWidth)) {
        next.push(item)
        continue
      }
      const pieces = splitPath(item, center, radius)
      if (pieces.length !== 1 || pieces[0].points.length !== item.points.length) changed = true
      next.push(...pieces)
      continue
    }
    if (item.type === 'text') {
      if (!near(item, center, radius)) {
        next.push(item)
        continue
      }
      const erased = rubText(item, center, radius)
      if (erased !== item) changed = true
      if (erased) next.push(erased)
      continue
    }
    next.push(item)
  }
  return changed ? next : items
}

export function rubBoard(items: Item[], from: Point, to: Point, radius: number) {
  const steps = Math.max(1, Math.ceil(dist(from, to) / Math.max(4, radius * 0.45)))
  let current = items
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    current = rubOnce(current, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, radius)
  }
  return current
}
