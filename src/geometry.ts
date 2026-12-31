import type { ArrowItem, Camera, Handle, Item, Point, Rect, Side } from './types'
import { tableLayout, type Divider } from './tableLayout'

import { figurePath } from './flow'
let hitContext: CanvasRenderingContext2D | null
export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function screenToWorld(sx: number, sy: number, cam: Camera): Point {
  return { x: (sx - cam.panX) / cam.zoom, y: (sy - cam.panY) / cam.zoom }
}

export function worldToScreen(wx: number, wy: number, cam: Camera): Point {
  return { x: wx * cam.zoom + cam.panX, y: wy * cam.zoom + cam.panY }
}

export function boundsOfPoints(points: Point[]): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  if (!points.length) return { x: 0, y: 0, w: 1, h: 1 }
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

// Each edit produces a new items array. Reuse its order and connection lookup
// while the camera, hover position or selection changes.
const itemOrder = new WeakMap<Item[], readonly Item[]>()
const itemLookup = new WeakMap<Item[], Map<string, Item>>()

export function orderedItems(items: Item[]) {
  let ordered = itemOrder.get(items)
  if (!ordered) {
    ordered = [...items].sort((a, b) => a.z - b.z)
    itemOrder.set(items, ordered)
  }
  return ordered
}

function lookup(items: Item[], id: string) {
  let index = itemLookup.get(items)
  if (!index) {
    index = new Map(items.map(item => [item.id, item]))
    itemLookup.set(items, index)
  }
  return index.get(id)
}

export function resolveEnds(arrow: ArrowItem, items: Item[]): { a: Point; b: Point } {
  const fromItem = arrow.from ? lookup(items, arrow.from.id) : undefined
  const toItem = arrow.to ? lookup(items, arrow.to.id) : undefined
  return {
    a: fromItem && arrow.from ? anchorPoint(fromItem, arrow.from.side) : { x: arrow.x, y: arrow.y },
    b: toItem && arrow.to ? anchorPoint(toItem, arrow.to.side) : { x: arrow.x2, y: arrow.y2 },
  }
}

export function rotationOf(item: { rotation?: number }) {
  return item.rotation || 0
}

export function rotatePoint(point: Point, center: Point, deg: number): Point {
  if (!deg) return point
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = point.x - center.x
  const dy = point.y - center.y
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos }
}

export function toLocal(item: Item, point: Point): Point {
  if (!item.rotation || item.type === 'arrow' || item.type === 'path') return point
  return rotatePoint(point, { x: item.x + item.w / 2, y: item.y + item.h / 2 }, -item.rotation)
}

export function itemBounds(item: Item, items: Item[] = []): Rect {
  if (item.type === 'arrow') {
    const { a, b } = resolveEnds(item, items)
    if(item.route==='curve'){
      const points=arrowSegments(a,b,item.route).map(([p])=>p)
      const center=connectionCenter(a,b,item.route)
      if(item.label){
        const half=item.label.length*7+6
        points.push({x:center.x-half,y:center.y-12},{x:center.x+half,y:center.y+12})
      }
      return boundsOfPoints([...points,b])
    }
    if(item.label) {
      const dx=Math.max(item.label.length*7+6, Math.abs(a.x-b.x)/2), dy=Math.max(12,Math.abs(a.y-b.y)/2)
      return { x:(a.x+b.x)/2-dx, y:(a.y+b.y)/2-dy, w:dx*2, h:dy*2 }
    }
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return { x, y, w: Math.max(12, Math.abs(b.x - a.x)), h: Math.max(12, Math.abs(b.y - a.y)) }
  }
  if (item.type === 'path') return boundsOfPoints(item.points)
  const box = item.type === 'frame' ? { x: item.x, y: item.y - 28, w: item.w, h: item.h + 28 } : { x: item.x, y: item.y, w: item.w, h: item.h }
  const rot = rotationOf(item)
  if (!rot) return box
  const center = { x: item.x + item.w / 2, y: item.y + item.h / 2 }
  return boundsOfPoints([
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ].map((corner) => rotatePoint(corner, center, rot)))
}

export function unionBounds(items: Item[]): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of items) {
    const b = itemBounds(item, items)
    minX = Math.min(minX, b.x)
    minY = Math.min(minY, b.y)
    maxX = Math.max(maxX, b.x + b.w)
    maxY = Math.max(maxY, b.y + b.h)
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 800, h: 600 }
  return { x: minX, y: minY, w: Math.max(40, maxX - minX), h: Math.max(40, maxY - minY) }
}

export function fitCamera(items: Item[], width: number, height: number): Camera {
  const b = items.length ? unionBounds(items) : { x: 0, y: 0, w: 960, h: 640 }
  const padLeft = 96
  const padTop = 92
  const padRight = 196
  const padBottom = 72
  const availW = Math.max(240, width - padLeft - padRight)
  const availH = Math.max(200, height - padTop - padBottom)
  const zoom = clamp(Math.min(availW / b.w, availH / b.h), 0.2, 1.15)
  return {
    zoom,
    panX: padLeft + (availW - b.w * zoom) / 2 - b.x * zoom,
    panY: padTop + (availH - b.h * zoom) / 2 - b.y * zoom,
  }
}

export function anchorPoint(item: Item, side: Side): Point {
  const b = item.type === 'arrow' || item.type === 'path' ? itemBounds(item) : { x: item.x, y: item.y, w: item.w, h: item.h }
  const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const local =
    side === 'n' ? { x: center.x, y: b.y } : side === 's' ? { x: center.x, y: b.y + b.h } : side === 'w' ? { x: b.x, y: center.y } : { x: b.x + b.w, y: center.y }
  if (item.type === 'rect' && item.figure) {
    const offset = item.figure === 'triangle' ? .25 : item.figure === 'input' || item.figure === 'manual' ? .09 : 0
    if (side === 'w') local.x += b.w*offset
    if (side === 'e') local.x -= b.w*offset
    if (side === 's' && item.figure === 'document') local.y -= b.h*.13
  }
  if (item.type === 'arrow' || item.type === 'path') return local
  return rotatePoint(local, center, rotationOf(item))
}

export function closestSide(item: Item, p: Point): Side {
  const local = toLocal(item, p)
  const b = item.type === 'arrow' || item.type === 'path' ? itemBounds(item) : { x: item.x, y: item.y, w: item.w, h: item.h }
  p = local
  const distances: [Side, number][] = [
    ['n', Math.abs(p.y - b.y)],
    ['s', Math.abs(p.y - (b.y + b.h))],
    ['w', Math.abs(p.x - b.x)],
    ['e', Math.abs(p.x - (b.x + b.w))],
  ]
  distances.sort((a, c) => a[1] - c[1])
  return distances[0][0]
}

export function connectionCenter(a:Point,b:Point,route?:ArrowItem['route']){
  const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2}
  if(route==='curve'){
    const dx=Math.abs(b.x-a.x), dy=Math.abs(b.y-a.y)
    const bow=Math.min(72,Math.max(0,Math.max(dx,dy)*.2-Math.min(dx,dy)*.5))
    if(dx>=dy)center.y-=bow
    else center.x+=bow
  }
  return center
}

export function arrowSegments(a: Point, b: Point, route: 'straight' | 'elbow' | 'curve' = 'elbow'): [Point, Point][] {
  if (route === 'straight') return [[a,b]]
  if (route === 'curve') {
    const horizontal = Math.abs(b.x-a.x) >= Math.abs(b.y-a.y)
    const center=connectionCenter(a,b,route)
    const ox=center.x-(a.x+b.x)/2, oy=center.y-(a.y+b.y)/2
    const points = Array.from({length:49}, (_,i)=>{
      const t=i/48, smooth=t*t*(3-2*t), bend=1.5*t-1.5*t*t+t*t*t
      return {x:a.x+(b.x-a.x)*(horizontal?bend:smooth)+ox*4*t*(1-t), y:a.y+(b.y-a.y)*(horizontal?smooth:bend)+oy*4*t*(1-t)}
    })
    return points.slice(1).map((p,i)=>[points[i],p])
  }
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return [[a, b]]
  if (Math.abs(dx) >= Math.abs(dy)) {
    const mid = { x: a.x + dx / 2, y: a.y }
    const mid2 = { x: a.x + dx / 2, y: b.y }
    return [
      [a, mid],
      [mid, mid2],
      [mid2, b],
    ]
  }
  const mid = { x: a.x, y: a.y + dy / 2 }
  const mid2 = { x: b.x, y: a.y + dy / 2 }
  return [
    [a, mid],
    [mid, mid2],
    [mid2, b],
  ]
}

export function segmentsToPath(segments: [Point, Point][]) {
  if (!segments.length) return ''
  let d = `M ${segments[0][0].x} ${segments[0][0].y}`
  for (const [, p] of segments) d += ` L ${p.x} ${p.y}`
  return d
}

function distToSeg(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len
  t = clamp(t, 0, 1)
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function pointInRect(p: Point, r: Rect, pad = 0) {
  return p.x >= r.x - pad && p.y >= r.y - pad && p.x <= r.x + r.w + pad && p.y <= r.y + r.h + pad
}

function hits(item: Item, point: Point, slack: number, items: Item[]) {
  const p = toLocal(item, point)
  if (item.type === 'arrow') {
    const { a, b } = resolveEnds(item, items)
    const center=connectionCenter(a,b,item.route)
    if(item.label && Math.abs(p.x-center.x)<item.label.length*7+6 && Math.abs(p.y-center.y)<12) return true
    return arrowSegments(a, b, item.route).some(([p1, p2]) => distToSeg(p, p1, p2) <= slack + item.strokeWidth / 2)
  }
  if (item.type === 'path') {
    const b = boundsOfPoints(item.points)
    if (!pointInRect(p, b, slack + 4)) return false
    for (let i = 1; i < item.points.length; i++) {
      if (distToSeg(p, item.points[i - 1], item.points[i]) <= slack) return true
    }
    return item.points.length === 1 && Math.hypot(p.x - item.points[0].x, p.y - item.points[0].y) <= slack
  }
  if (item.type === 'ellipse') {
    const rx = item.w / 2
    const ry = item.h / 2
    if (rx <= 0 || ry <= 0) return false
    const dx = (p.x - (item.x + rx)) / rx
    const dy = (p.y - (item.y + ry)) / ry
    return dx * dx + dy * dy <= 1
  }
  if (item.type === 'rect' && item.figure && typeof document !== 'undefined') {
    hitContext ??= document.createElement('canvas').getContext('2d')
    if (hitContext) return hitContext.isPointInPath(new Path2D(figurePath(item.figure,item.w,item.h)), p.x-item.x,p.y-item.y)
  }
  if (item.type === 'diamond') {
    const dx = Math.abs(p.x - (item.x + item.w / 2)) / (item.w / 2)
    const dy = Math.abs(p.y - (item.y + item.h / 2)) / (item.h / 2)
    return dx + dy <= 1
  }
  if (item.type === 'frame') {
    const title: Rect = { x: item.x, y: item.y - 30, w: Math.min(item.w, 280), h: 30 }
    if (pointInRect(p, title)) return true
    const outer = pointInRect(p, item, 6)
    const inner = pointInRect(p, { x: item.x + 14, y: item.y + 14, w: item.w - 28, h: item.h - 28 })
    return outer && !inner && item.w > 28 && item.h > 28
  }
  return pointInRect(p, item)
}

export function tableCellAt(item: Extract<Item, { type: 'table' }>, point: Point): { row: number; col: number } {
  const local = toLocal(item, point)
  const { x, y } = tableLayout(item)
  const col = x.findIndex((edge, i) => i > 0 && local.x - item.x < edge)
  const row = y.findIndex((edge, i) => i > 0 && local.y - item.y < edge)
  return { row: row < 0 ? item.rows - 1 : row - 1, col: col < 0 ? item.cols - 1 : col - 1 }
}

export function tableDividerAt(item: Item, point: Point, zoom: number): Divider | undefined {
  if (item.type !== 'table' || item.locked || item.groupId) return
  const local = toLocal(item, point)
  const { x, y } = tableLayout(item)
  let closest: Divider | undefined
  let distance = 5 / zoom
  function check(axis: Divider['axis'], edges: number[], position: number) {
    for (let i = 1; i < edges.length; i++) {
      const gap = Math.abs(position - edges[i])
      const size = position < edges[i] ? edges[i] - edges[i - 1] : (edges[i + 1] ?? Infinity) - edges[i]
      if (gap <= distance && gap < size / 3) {
        closest = { axis, index: i - 1 }
        distance = gap
      }
    }
  }
  check('col', x, local.x - item.x)
  check('row', y, local.y - item.y)
  return closest
}

export function hitTest(items: Item[], p: Point, zoom: number, skip?: Set<string>): Item | null {
  const slack = 8 / zoom
  const ordered = orderedItems(items)
  for (let i = ordered.length - 1; i >= 0; i--) {
    const item = ordered[i]
    if (skip?.has(item.id)) continue
    if (hits(item, p, slack, items)) return item
  }
  return null
}

export function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

export function normalizeRect(x: number, y: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x, x2),
    y: Math.min(y, y2),
    w: Math.abs(x2 - x),
    h: Math.abs(y2 - y),
  }
}

function frameChrome(item: Item): Rect[] {
  const t = 16
  return [
    { x: item.x, y: item.y - 30, w: Math.min(item.w, 280), h: 30 },
    { x: item.x, y: item.y, w: item.w, h: t },
    { x: item.x, y: item.y + item.h - t, w: item.w, h: t },
    { x: item.x, y: item.y, w: t, h: item.h },
    { x: item.x + item.w - t, y: item.y, w: t, h: item.h },
  ]
}

export function marqueeHits(item: Item, rect: Rect, items: Item[]) {
  if (item.type === 'frame') {
    const box = { x: item.x, y: item.y, w: item.w, h: item.h }
    const enclosed = rect.x <= box.x && rect.y <= box.y && rect.x + rect.w >= box.x + box.w && rect.y + rect.h >= box.y + box.h
    if (enclosed) return true
    return frameChrome(item).some((part) => intersects(part, rect))
  }
  return intersects(itemBounds(item, items), rect)
}

export function handlePoints(rect: Rect, cam: Camera): Record<Handle, Point> {
  const s = worldToScreen(rect.x, rect.y, cam)
  const e = worldToScreen(rect.x + rect.w, rect.y + rect.h, cam)
  const mx = (s.x + e.x) / 2
  const my = (s.y + e.y) / 2
  return {
    nw: { x: s.x, y: s.y },
    n: { x: mx, y: s.y },
    ne: { x: e.x, y: s.y },
    e: { x: e.x, y: my },
    se: { x: e.x, y: e.y },
    s: { x: mx, y: e.y },
    sw: { x: s.x, y: e.y },
    w: { x: s.x, y: my },
  }
}

export function applyResize(start: Rect, handle: Handle, dx: number, dy: number, minW: number, minH: number): Rect {
  let { x, y, w, h } = start
  if (handle.includes('e')) w += dx
  if (handle.includes('s')) h += dy
  if (handle.includes('w')) {
    x += dx
    w -= dx
  }
  if (handle.includes('n')) {
    y += dy
    h -= dy
  }
  if (w < minW) {
    if (handle.includes('w')) x -= minW - w
    w = minW
  }
  if (h < minH) {
    if (handle.includes('n')) y -= minH - h
    h = minH
  }
  return { x, y, w, h }
}

function lumaOf(fill: string) {
  const hex = fill.replace('#', '')
  if (hex.length !== 6) return 1
  const r = Number.parseInt(hex.slice(0, 2), 16)
  const g = Number.parseInt(hex.slice(2, 4), 16)
  const b = Number.parseInt(hex.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

export function isDarkPaper(color: string) {
  if (!color || color === 'transparent') return false
  return lumaOf(color) < 0.45
}

export function defaultTextColor(paper: string) {
  return isDarkPaper(paper) ? '#FFFFFF' : '#221E1A'
}

export function contrastInk(fill: string) {
  if (!fill || fill === 'transparent' || fill.toLowerCase() === '#ffffff' || fill.toLowerCase() === '#f7f4ee') {
    return '#221E1A'
  }
  return lumaOf(fill) > 0.64 ? '#221E1A' : '#FBF8F3'
}

export function inkOn(fill: string, paper: string) {
  if (!fill || fill === 'transparent') return defaultTextColor(paper)
  return contrastInk(fill)
}

export function viewportWorld(cam: Camera, width: number, height: number): Rect {
  const a = screenToWorld(0, 0, cam)
  const b = screenToWorld(width, height, cam)
  return normalizeRect(a.x, a.y, b.x, b.y)
}

export type SnapGuide = { axis: 'x' | 'y'; at: number }

function edgeLines(box: Rect) {
  return {
    x: [box.x, box.x + box.w / 2, box.x + box.w],
    y: [box.y, box.y + box.h / 2, box.y + box.h],
  }
}

export function snapMove(moving: Rect, others: Rect[], zoom: number): { dx: number; dy: number; guides: SnapGuide[] } {
  const threshold = 7 / Math.max(zoom, 0.15)
  const source = edgeLines(moving)
  let bestX = { dist: threshold, delta: 0, at: 0, hit: false }
  let bestY = { dist: threshold, delta: 0, at: 0, hit: false }
  for (const other of others) {
    const target = edgeLines(other)
    for (const from of source.x) {
      for (const to of target.x) {
        const dist = Math.abs(from - to)
        if (dist < bestX.dist) bestX = { dist, delta: to - from, at: to, hit: true }
      }
    }
    for (const from of source.y) {
      for (const to of target.y) {
        const dist = Math.abs(from - to)
        if (dist < bestY.dist) bestY = { dist, delta: to - from, at: to, hit: true }
      }
    }
  }
  const guides: SnapGuide[] = []
  if (bestX.hit) guides.push({ axis: 'x', at: bestX.at })
  if (bestY.hit) guides.push({ axis: 'y', at: bestY.at })
  return { dx: bestX.hit ? bestX.delta : 0, dy: bestY.hit ? bestY.delta : 0, guides }
}
