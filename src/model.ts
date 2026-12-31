import { boundsOfPoints, itemBounds, resolveEnds, rotatePoint, toLocal } from './geometry'
import { freshMindRoot, mindAnchor, normalizeMindRoot, refitMind } from './mind'
import type { AlignX, AlignY, Camera, DistributeAxis, EndRef, Handle, ImageItem, Item, MindItem, ObjectAlign, Point, Prefs, Rect, ShapeItem, StylePatch, TextItem, Tool, VideoItem } from './types'
import { BOX_FONT, DEFAULT_PREFS, boardBackground, fontIdOf, fontStack, penStyleOf } from './types'

import { figures } from './types'
import { known, lineOptions, padding } from './flow'
import { cleanRuns, readMarks } from './rich'
import { cellIndex, readCellMedia } from './cellMedia'
import type { TableCell } from './types'
import { MIN_TRACK, readSizes, tableLayout, withTableSizes, type TableAxis } from './tableLayout'
const TYPES = new Set(['sticky', 'text', 'rect', 'ellipse', 'diamond', 'frame', 'table', 'mind', 'path', 'arrow', 'image', 'video', 'notion'])

export const TABLE_MAX_ROWS = 16
export const TABLE_MAX_COLS = 10
const TABLE_ROWS = 3
const TABLE_COLS = 3

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3)
}

export function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function sameItems(a: Item[], b: Item[]) {
  return a === b || (a.length === b.length && a.every((item, i) => sameData(item, b[i])))
}

// Board data is immutable and JSON-shaped. Skip shared subtrees and compare
// only changed fields, treating absent optional properties like undefined.
function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameData(v, b[i]))
  }
  if (Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  for (const key of Object.keys(left)) if (!sameData(left[key], right[key])) return false
  for (const key of Object.keys(right)) if (right[key] !== undefined && !Object.hasOwn(left, key)) return false
  return true
}

export function nextZ(items: Item[]) {
  return items.reduce((max, item) => Math.max(max, item.z), 0) + 1
}

function num(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function str(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function alignX(value: unknown): AlignX {
  return value === 'left' || value === 'right' || value === 'center' ? value : 'center'
}

function alignY(value: unknown): AlignY {
  return value === 'top' || value === 'bottom' || value === 'middle' ? value : 'middle'
}

function alignOf(raw: Record<string, unknown>) {
  return { alignX: alignX(raw.alignX), alignY: alignY(raw.alignY), fontFamily: fontIdOf(raw.fontFamily) }
}

function spin(raw: Record<string, unknown>): { rotation?: number } {
  const n = num(raw.rotation, 0)
  const rotation = ((n % 360) + 360) % 360
  if (rotation < 0.05 || rotation > 359.95) return {}
  return { rotation: Math.round(rotation * 10) / 10 }
}

function itemFlags(raw: Record<string, unknown>): { locked?: boolean; groupId?: string } {
  const extra: { locked?: boolean; groupId?: string } = {}
  if (raw.locked === true) extra.locked = true
  if (typeof raw.groupId === 'string' && raw.groupId.trim()) extra.groupId = raw.groupId.trim().slice(0, 40)
  return extra
}

export function normalizeItem(raw: unknown): Item | null {
  const item = readItem(raw)
  if (!item || !raw || typeof raw !== 'object') return item
  return { ...item, ...itemFlags(raw as Record<string, unknown>) }
}

function readItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !TYPES.has(String(r.type))) return null
  const box = {
    id: r.id,
    x: num(r.x, 0),
    y: num(r.y, 0),
    w: num(r.w, 160),
    h: num(r.h, 120),
    z: num(r.z, 1),
  }
  const runs = cleanRuns(r.runs, str(r.text).length)
  const emptyMarks = r.text ? undefined : readMarks(r.emptyMarks)
  switch (r.type) {
    case 'sticky':
      return { ...box, type: 'sticky', text: str(r.text), runs, emptyMarks, color: str(r.color, DEFAULT_PREFS.sticky), fontSize: num(r.fontSize, BOX_FONT), ...alignOf(r), ...spin(r) }
    case 'text':
      return fitTextItem({
        ...box,
        type: 'text',
        text: str(r.text), runs, emptyMarks,
        color: str(r.color, DEFAULT_PREFS.textColor),
        fontSize: num(r.fontSize, 20),
        ...alignOf(r),
        ...spin(r),
      })
    case 'rect':
    case 'ellipse':
    case 'diamond':
      return fitShapeFont({
        ...box,
        type: r.type,
        figure: r.type === 'rect' ? known(figures,r.figure) : undefined,
        text: str(r.text), runs, emptyMarks,
        fill: str(r.fill, '#FFFFFF'),
        stroke: str(r.stroke, '#221E1A'),
        fontSize: num(r.fontSize, BOX_FONT),
        ...(typeof r.fontCap === 'number' && Number.isFinite(r.fontCap) ? { fontCap: Math.min(96, Math.max(8, Math.round(r.fontCap))) } : {}),
        ...alignOf(r),
        ...spin(r),
      })
    case 'frame':
      return { ...box, type: 'frame', title: str(r.title, '画框'), color: str(r.color, '#8A8178'), ...spin(r) }
    case 'mind': {
      const mind: MindItem = {
        ...box,
        type: 'mind',
        root: normalizeMindRoot(r.root),
        fill: str(r.fill, '#221E1A'),
        stroke: str(r.stroke, '#8A8178'),
        fontSize: num(r.fontSize, BOX_FONT),
        fontFamily: fontIdOf(r.fontFamily),
        ...spin(r),
      }
      return refitMind(mind)
    }
    case 'table':
      return normalizeTable(box, r)
    case 'path':
      return {
        ...box,
        type: 'path',
        points: Array.isArray(r.points) ? r.points.filter(isPoint) : [],
        stroke: str(r.stroke, '#221E1A'),
        strokeWidth: num(r.strokeWidth, 2.5),
        penStyle: penStyleOf(r.penStyle),
      }
    case 'arrow': {
      const from = endRef(r.from)
      const to = endRef(r.to)
      return {
        ...box,
        type: 'arrow',
        ...lineOptions(r),
        label: str(r.label).slice(0,80),
        x2: num(r.x2, box.x + 80),
        y2: num(r.y2, box.y),
        stroke: str(r.stroke, '#221E1A'),
        strokeWidth: num(r.strokeWidth, 2.3),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }
    }
    case 'image': {
      const src = str(r.src)
      if (!src.startsWith('data:image/')) return null
      return { ...box, type: 'image', src, name: str(r.name, '图片').slice(0, 80), ...spin(r) }
    }
    case 'video': {
      const src = str(r.src)
      const poster = str(r.poster)
      if (!src.startsWith('data:video/') || !poster.startsWith('data:image/')) return null
      return { ...box, type: 'video', src, poster, name: str(r.name, '视频').slice(0, 80), ...spin(r) }
    }
    case 'notion':
      return {
        ...box,
        type: 'notion',
        pageId: str(r.pageId),
        title: str(r.title, '未命名页面'),
        excerpt: str(r.excerpt),
        url: str(r.url),
        icon: str(r.icon, '📄'),
        ...spin(r),
      }
    default:
      return null
  }
}

function clampCount(value: unknown, fallback: number, max: number) {
  const n = Math.round(num(value, fallback))
  return Math.min(max, Math.max(1, n))
}

function normalizeTable(box: { id: string; x: number; y: number; w: number; h: number; z: number }, raw: Record<string, unknown>): Item {
  const rows = clampCount(raw.rows, TABLE_ROWS, TABLE_MAX_ROWS)
  const cols = clampCount(raw.cols, TABLE_COLS, TABLE_MAX_COLS)
  const source = Array.isArray(raw.cells) ? raw.cells : []
  const cells = Array.from({ length: rows * cols }, (_, index) => str(source[index]).slice(0, 2000))
  const fills = Array.isArray(raw.cellFills) ? raw.cellFills : []
  const cellFills = Array.from({ length: rows * cols }, (_, index) => str(fills[index]).slice(0, 32))
  const media = Array.isArray(raw.cellMedia) ? raw.cellMedia : []
  const marks = Array.isArray(raw.cellMarks) ? raw.cellMarks : []
  return {
    ...box,
    type: 'table',
    rows,
    cols,
    colWidths: readSizes(raw.colWidths, cols),
    rowHeights: readSizes(raw.rowHeights, rows),
    cells,
    cellFills,
    cellMarks: marks.length ? cells.map((_, i) => readMarks(marks[i]) ?? null) : undefined,
    cellMedia: cells.map((_, index) => readCellMedia(media[index])),
    fill: str(raw.fill, '#FBF8F3'),
    stroke: str(raw.stroke, '#221E1A'),
    fontSize: num(raw.fontSize, BOX_FONT),
    ...alignOf(raw),
    ...spin(raw),
  }
}

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return typeof p.x === 'number' && typeof p.y === 'number'
}

function endRef(value: unknown): EndRef | undefined {
  if (!value || typeof value !== 'object') return undefined
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string') return undefined
  if (v.side !== 'n' && v.side !== 'e' && v.side !== 's' && v.side !== 'w') return undefined
  return { id: v.id, side: v.side }
}

export function isCamera(value: unknown): value is Camera {
  if (!value || typeof value !== 'object') return false
  const c = value as Record<string, unknown>
  return typeof c.panX === 'number' && typeof c.panY === 'number' && typeof c.zoom === 'number' && c.zoom > 0
}

function boardKey(sessionId: string) {
  return `zhijian.board.v1.${sessionId}`
}

function viewKey(sessionId: string) {
  return `zhijian.view.v1.${sessionId}`
}

// A pan changes only three numbers. Avoid copying embedded media to localStorage.
export function saveView(sessionId: string, camera: Camera) {
  try {
    localStorage.setItem(viewKey(sessionId), JSON.stringify(camera))
  } catch {
    // A full cache still contains the last view saved with the document.
  }
}

export type BoardFile = { name: string; items: Item[]; camera: Camera; background: string; dots: boolean }

export function sameBoard(a: BoardFile, b: BoardFile) {
  return a.name === b.name && a.background === b.background && a.dots === b.dots &&
    a.camera.panX === b.camera.panX && a.camera.panY === b.camera.panY && a.camera.zoom === b.camera.zoom &&
    sameItems(a.items, b.items)
}

export function serializeBoard(board: BoardFile) {
  return boardText(board.name, board.items, board.camera, board.background, board.dots)
}

export function boardText(name: string, items: Item[], camera: Camera, background: string, dots = true) {
  return JSON.stringify({ version: 1, name, items, camera, background: boardBackground(background), dots }, null, 2)
}

export function parseBoard(raw: string): BoardFile | null {
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null
    const items = data.items.map(normalizeItem).filter((item): item is Item => !!item)
    if (data.items.length > 0 && items.length === 0) return null
    const name = typeof data.name === 'string' ? data.name.trim().slice(0, 40) : ''
    return {
      name: name || '未命名',
      items,
      camera: isCamera(data.camera) ? data.camera : { panX: 72, panY: 48, zoom: 1 },
      background: boardBackground(data.background),
      dots: data.dots !== false,
    }
  } catch {
    return null
  }
}

export function loadBoard(sessionId: string, legacy = false): BoardFile | null {
  try {
    const raw = localStorage.getItem(boardKey(sessionId))
    if (!raw) return legacy ? parseBoard(localStorage.getItem('zhijian.board.v1') || 'null') : null
    const board = parseBoard(raw)
    if (!board) return null
    try {
      const view = localStorage.getItem(viewKey(sessionId))
      const camera = view && JSON.parse(view)
      if (isCamera(camera)) board.camera = camera
    } catch {
      // Ignore invalid view data without losing the document.
    }
    return board
  } catch {
    return null
  }
}

export function saveBoard(sessionId: string, name: string, items: Item[], camera: Camera, background: string, dots = true) {
  try {
    localStorage.setItem(boardKey(sessionId), JSON.stringify({ version: 1, name, items, camera, background: boardBackground(background), dots }))
    localStorage.removeItem(viewKey(sessionId))
    return true
  } catch {
    return false
  }
}

let textMeasure: CanvasRenderingContext2D | null = null

export function fitTextItem<T extends TextItem>(item: T): T {
  const display = item.fontSize >= 36
  const lineRatio = display ? 1.12 : 1.35
  const weight = display ? 600 : 500
  const tracking = display ? -0.045 * item.fontSize : 0
  const sample = item.text.length ? item.text : '文字'
  const lines = sample.split('\n')
  if (!textMeasure && typeof document !== 'undefined') {
    textMeasure = document.createElement('canvas').getContext('2d')
  }
  let widest = item.fontSize
  if (textMeasure) {
    textMeasure.font = measuredFont(item, item.fontSize, weight)
    for (const line of lines) {
      const content = line || ' '
      const gaps = Math.max(0, [...content].length - 1)
      widest = Math.max(widest, textMeasure.measureText(content).width + tracking * gaps)
    }
  } else {
    for (const line of lines) widest = Math.max(widest, [...(line || ' ')].length * item.fontSize)
  }
  const w = Math.ceil(widest) + 4
  const h = Math.ceil(lines.length * item.fontSize * lineRatio)
  if (item.w === w && item.h === h) return item
  return { ...item, w, h }
}

function shapeInner(item: ShapeItem) {
  const [x,t,b]=padding(item)
  return { w:Math.max(8,item.w*(1-2*x)), h:Math.max(8,item.h*(1-t-b)) }
}

export function shapeFontCap(item: ShapeItem) {
  const inner = shapeInner(item)
  return Math.min(72, Math.max(10, Math.round(Math.min(inner.w, inner.h) * 0.34)))
}

function measuredFont(item: ShapeItem | TextItem, size: number, weight: number) {
  const italic = item.runs?.some(r => r.format.italic) ? 'italic ' : ''
  const bold = item.runs?.some(r => r.format.bold)
  return `${italic}${bold ? 750 : weight} ${size}px ${fontStack(item.fontFamily)}`
}

function shapeTextFits(text: string, fontSize: number, maxW: number, maxH: number, font: string) {
  if (!textMeasure && typeof document !== 'undefined') {
    textMeasure = document.createElement('canvas').getContext('2d')
  }
  if (textMeasure) textMeasure.font = font
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    const source = para.length ? para : ' '
    for (const ch of source) {
      const next = line + ch
      const width = textMeasure ? textMeasure.measureText(next).width : [...next].length * fontSize
      if (line && width > maxW) {
        lines.push(line)
        line = ch
      } else line = next
    }
    lines.push(line)
  }
  let widest = 0
  if (textMeasure) {
    for (const line of lines) widest = Math.max(widest, textMeasure.measureText(line || ' ').width)
  } else {
    for (const line of lines) widest = Math.max(widest, [...(line || ' ')].length * fontSize)
  }
  return widest <= maxW + 0.5 && lines.length * fontSize * 1.4 <= maxH + 0.5
}

export function fitShapeFont<T extends ShapeItem>(item: T): T {
  const inner = shapeInner(item)
  const cap = Math.min(96, Math.max(8, Math.round(item.fontCap ?? (item.text.trim() ? Math.max(item.fontSize, shapeFontCap(item)) : shapeFontCap(item)))))
  let size = cap
  const text = item.text.trim() ? item.text : ''
  if (text) {
    while (size > 8 && !shapeTextFits(text, size, inner.w, inner.h, measuredFont(item, size, 500))) size -= 1
  }
  if (item.fontSize === size && item.fontCap === cap) return item
  return { ...item, fontSize: size, fontCap: cap }
}

export function textForDrag(item: TextItem, rect: Rect): TextItem {
  const sample = item.text.length ? item.text : '文字'
  const lines = Math.max(1, sample.split('\n').length)
  let font = rect.h / (lines * 1.35)
  if (font >= 36) font = rect.h / (lines * 1.12)
  const fontSize = Math.min(200, Math.max(8, Math.round(font)))
  const fitted = fitTextItem({ ...item, fontSize })
  return { ...fitted, x: rect.x, y: rect.y, w: Math.max(rect.w, fitted.w), h: Math.max(rect.h, fitted.h) }
}

export function resizeText(item: TextItem, handle: Handle, dx: number, dy: number): TextItem {
  const box = resizeRect(item, handle, dx, dy)
  const scaleX = box.w / Math.max(1, item.w)
  const scaleY = box.h / Math.max(1, item.h)
  const edgeX = handle === 'e' || handle === 'w'
  const edgeY = handle === 'n' || handle === 's'
  const scale = edgeX ? scaleX : edgeY ? scaleY : Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY
  const fontSize = Math.min(200, Math.max(8, Math.round(item.fontSize * Math.max(scale, 0))))
  const fitted = fitTextItem({ ...item, fontSize })
  const w = Math.max(box.w, fitted.w)
  const h = Math.max(box.h, fitted.h)
  let x = item.x
  let y = item.y
  if (handle.includes('w')) x = item.x + item.w - w
  else if (!handle.includes('e')) x = item.x + (item.w - w) / 2
  if (handle.includes('n')) y = item.y + item.h - h
  else if (!handle.includes('s')) y = item.y + (item.h - h) / 2
  return { ...item, fontSize, x, y, w, h }
}

export function seedItems(): Item[] {
  const items: Item[] = [
    {
      id: 'seed-frame',
      type: 'frame',
      x: 72,
      y: 214,
      w: 860,
      h: 390,
      z: 0,
      title: '从这里开始',
      color: '#8A8178',
    },
    {
      id: 'seed-a',
      type: 'sticky',
      x: 108,
      y: 270,
      w: 220,
      h: 176,
      z: 1,
      color: '#F3E3A1',
      text: '双击就能写。\n拖四角改大小，拖本身移动。',
      fontSize: BOX_FONT,
      fontFamily: 'sans',
      alignX: 'center',
      alignY: 'middle',
    },
    {
      id: 'seed-b',
      type: 'sticky',
      x: 392,
      y: 304,
      w: 220,
      h: 176,
      z: 2,
      color: '#D5E4C6',
      text: '滚轮平移。\nCtrl + 滚轮缩放。\n按住空格也可以拖动。',
      fontSize: BOX_FONT,
      fontFamily: 'sans',
      alignX: 'center',
      alignY: 'middle',
    },
    {
      id: 'seed-c',
      type: 'sticky',
      x: 676,
      y: 270,
      w: 220,
      h: 176,
      z: 3,
      color: '#C9DEF6',
      text: '打开右侧 Notion，\n把页面拖进这张板。',
      fontSize: BOX_FONT,
      fontFamily: 'sans',
      alignX: 'center',
      alignY: 'middle',
    },
    {
      id: 'seed-arrow-1',
      type: 'arrow',
      x: 328,
      y: 358,
      x2: 392,
      y2: 392,
      w: 0,
      h: 0,
      z: 4,
      stroke: '#221E1A',
      strokeWidth: 2.3,
      from: { id: 'seed-a', side: 'e' },
      to: { id: 'seed-b', side: 'w' },
    },
    {
      id: 'seed-arrow-2',
      type: 'arrow',
      x: 612,
      y: 392,
      x2: 676,
      y2: 358,
      w: 0,
      h: 0,
      z: 4,
      stroke: '#221E1A',
      strokeWidth: 2.3,
      from: { id: 'seed-b', side: 'e' },
      to: { id: 'seed-c', side: 'w' },
    },
    {
      id: 'seed-title',
      type: 'text',
      x: 76,
      y: 58,
      w: 460,
      h: 84,
      z: 5,
      text: '纸间',
      color: '#221E1A',
      fontSize: 64,
      fontFamily: 'sans',
      alignX: 'center',
      alignY: 'middle',
    },
    {
      id: 'seed-sub',
      type: 'text',
      x: 78,
      y: 148,
      w: 680,
      h: 40,
      z: 6,
      text: '把散落的想法铺开，再按原来的结构送回 Notion。',
      color: '#6F675F',
      fontSize: 18,
      fontFamily: 'sans',
      alignX: 'center',
      alignY: 'middle',
    },
  ]
  return items.map((item) => (item.type === 'text' ? fitTextItem(item) : item))
}

const DEFAULT_SIZE: Record<string, { w: number; h: number; minW: number; minH: number }> = {
  sticky: { w: 210, h: 170, minW: 120, minH: 96 },
  text: { w: 280, h: 56, minW: 80, minH: 36 },
  rect: { w: 180, h: 120, minW: 48, minH: 40 },
  ellipse: { w: 160, h: 160, minW: 40, minH: 40 },
  diamond: { w: 170, h: 150, minW: 48, minH: 48 },
  frame: { w: 460, h: 300, minW: 180, minH: 140 },
  table: { w: 420, h: 168, minW: 180, minH: 72 },
  mind: { w: 280, h: 140, minW: 80, minH: 40 },
}

export function minSize(type: Item['type']) {
  return DEFAULT_SIZE[type] ?? { w: 160, h: 120, minW: 40, minH: 40 }
}

export function createItem(tool: Tool, at: Point, id: string, z: number, prefs: Prefs): Item | null {
  const size = DEFAULT_SIZE[tool]
  if (tool === 'sticky' && size) {
    return { id, type: 'sticky', x: at.x, y: at.y, w: size.w, h: size.h, z, text: '', color: prefs.sticky, fontSize: prefs.boxFontSize, fontFamily: prefs.fontFamily, alignX: prefs.alignX, alignY: prefs.alignY }
  }
  if (tool === 'text' && size) {
    return fitTextItem({
      id,
      type: 'text',
      x: at.x,
      y: at.y,
      w: size.w,
      h: size.h,
      z,
      text: '',
      color: prefs.textColor,
      fontSize: prefs.fontSize,
      fontFamily: prefs.fontFamily,
      alignX: prefs.alignX,
      alignY: prefs.alignY,
    })
  }
  if ((tool === 'rect' || tool === 'ellipse' || tool === 'diamond') && size) {
    return {
      id,
      type: tool,
      ...(tool==='rect' ? {figure:prefs.figure} : {}),
      x: at.x,
      y: at.y,
      w: size.w,
      h: size.h,
      z,
      text: '',
      fill: prefs.fill,
      stroke: prefs.stroke,
      fontSize: prefs.boxFontSize,
      fontFamily: prefs.fontFamily,
      alignX: prefs.alignX,
      alignY: prefs.alignY,
    }
  }
  if (tool === 'frame' && size) {
    return { id, type: 'frame', x: at.x, y: at.y, w: size.w, h: size.h, z, title: '', color: '#8A8178' }
  }
  if (tool === 'mind') {
    const mind: MindItem = {
      id,
      type: 'mind',
      x: at.x,
      y: at.y,
      w: 1,
      h: 1,
      z,
      root: freshMindRoot(),
      fill: '#221E1A',
      stroke: prefs.stroke,
      fontSize: prefs.boxFontSize,
      fontFamily: prefs.fontFamily,
    }
    return refitMind(mind, at)
  }
  if (tool === 'table' && size) {
    return {
      id,
      type: 'table',
      x: at.x,
      y: at.y,
      w: size.w,
      h: size.h,
      z,
      rows: TABLE_ROWS,
      cols: TABLE_COLS,
      cells: Array<string>(TABLE_ROWS * TABLE_COLS).fill(''),
      cellFills: Array<string>(TABLE_ROWS * TABLE_COLS).fill(''),
      cellMedia: Array(TABLE_ROWS * TABLE_COLS).fill(null),
      fill: prefs.fill === 'transparent' ? '#FBF8F3' : prefs.fill,
      stroke: prefs.stroke,
      fontSize: prefs.boxFontSize,
      fontFamily: prefs.fontFamily,
      alignX: prefs.alignX,
      alignY: prefs.alignY,
    }
  }
  if (tool === 'pen') {
    return {
      id,
      type: 'path',
      x: at.x,
      y: at.y,
      w: 1,
      h: 1,
      z,
      points: [at],
      stroke: prefs.stroke,
      strokeWidth: prefs.penWidth,
      penStyle: prefs.penStyle,
    }
  }
  if (tool === 'arrow') {
    return { id, type: 'arrow', x: at.x, y: at.y, x2: at.x, y2: at.y, w: 0, h: 0, z, stroke: prefs.stroke, strokeWidth: prefs.arrowWidth, ...lineOptions(prefs) }
  }
  return null
}

export function dragRect(origin: Point, current: Point, moved: boolean, fallback: { w: number; h: number; minW: number; minH: number }): Rect {
  if (!moved) return { x: origin.x, y: origin.y, w: fallback.w, h: fallback.h }
  let w = Math.max(fallback.minW, Math.abs(current.x - origin.x))
  let h = Math.max(fallback.minH, Math.abs(current.y - origin.y))
  w = Math.min(w, 8000)
  h = Math.min(h, 8000)
  const x = current.x >= origin.x ? origin.x : origin.x - w
  const y = current.y >= origin.y ? origin.y : origin.y - h
  return { x, y, w, h }
}

export function reverseArrow(arrow: Extract<Item, { type: 'arrow' }>): Extract<Item, { type: 'arrow' }> {
  const from = arrow.to
  const to = arrow.from
  const next = { ...arrow, x: arrow.x2, y: arrow.y2, x2: arrow.x, y2: arrow.y }
  if (from) next.from = from
  else delete next.from
  if (to) next.to = to
  else delete next.to
  return next
}

export function materializeArrow(arrow: Extract<Item, { type: 'arrow' }>, items: Item[]) {
  const { a, b } = resolveEnds(arrow, items)
  return { ...arrow, x: a.x, y: a.y, x2: b.x, y2: b.y }
}

export function translateItem(item: Item, dx: number, dy: number, detach: boolean, items: Item[]): Item {
  if (item.type === 'arrow') {
    const arrow = materializeArrow(item, items)
    return {
      ...arrow,
      x: arrow.x + dx,
      y: arrow.y + dy,
      x2: arrow.x2 + dx,
      y2: arrow.y2 + dy,
      ...(detach ? { from: undefined, to: undefined } : {}),
    }
  }
  if (item.type === 'path') {
    const points = item.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
    const b = points.reduce(
      (acc, p) => ({
        minX: Math.min(acc.minX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxX: Math.max(acc.maxX, p.x),
        maxY: Math.max(acc.maxY, p.y),
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
    )
    return {
      ...item,
      points,
      x: b.minX,
      y: b.minY,
      w: Math.max(1, b.maxX - b.minX),
      h: Math.max(1, b.maxY - b.minY),
    }
  }
  return { ...item, x: item.x + dx, y: item.y + dy }
}

export function isLocked(item: Item | undefined | null) {
  return !!item?.locked
}

export function expandGroupIds(items: Item[], ids: string[]) {
  const set = new Set(ids)
  const groups = new Set(items.filter((item) => set.has(item.id) && item.groupId).map((item) => item.groupId!))
  if (!groups.size) return set
  for (const item of items) {
    if (item.groupId && groups.has(item.groupId)) set.add(item.id)
  }
  return set
}

export function expandMoveIds(items: Item[], ids: string[]) {
  const set = expandGroupIds(items, ids)
  for (const id of [...set]) {
    const frame = items.find((it) => it.id === id && it.type === 'frame')
    if (!frame || frame.type !== 'frame' || frame.locked) continue
    for (const item of items) {
      if (item.id === frame.id || item.locked) continue
      const b = itemBounds(item, items)
      const local = toLocal(frame, { x: b.x + b.w / 2, y: b.y + b.h / 2 })
      if (local.x >= frame.x && local.x <= frame.x + frame.w && local.y >= frame.y && local.y <= frame.y + frame.h) set.add(item.id)
    }
  }
  for (const id of [...set]) {
    if (items.find((item) => item.id === id)?.locked) set.delete(id)
  }
  return set
}

function selectedBoxes(items: Item[], ids: string[]) {
  return items.filter((item) => ids.includes(item.id) && !item.locked)
}

function boundsUnion(list: Item[], all: Item[]): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of list) {
    const b = itemBounds(item, all)
    minX = Math.min(minX, b.x)
    minY = Math.min(minY, b.y)
    maxX = Math.max(maxX, b.x + b.w)
    maxY = Math.max(maxY, b.y + b.h)
  }
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

function frameChildren(items: Item[], frame: Item) {
  if (frame.type !== 'frame') return [] as Item[]
  return items.filter((item) => {
    if (item.id === frame.id || item.locked) return false
    const b = itemBounds(item, items)
    const local = toLocal(frame, { x: b.x + b.w / 2, y: b.y + b.h / 2 })
    return local.x >= frame.x && local.x <= frame.x + frame.w && local.y >= frame.y && local.y <= frame.y + frame.h
  })
}

function shiftSelection(items: Item[], deltas: Map<string, Point>) {
  const moving = new Set(deltas.keys())
  return items.map((item) => {
    const delta = deltas.get(item.id)
    if (!delta || (!delta.x && !delta.y)) return item
    return translateItem(item, delta.x, delta.y, item.type === 'arrow' && moving.has(item.id), items)
  })
}

function collectAlignMoves(items: Item[], ids: string[], deltaOf: (item: Item, box: Rect, union: Rect) => Point) {
  const picked = selectedBoxes(items, ids)
  if (picked.length < 2) return null
  const union = boundsUnion(picked, items)
  const deltas = new Map<string, Point>()
  const selected = new Set(picked.map((item) => item.id))
  for (const item of picked) {
    const delta = deltaOf(item, itemBounds(item, items), union)
    deltas.set(item.id, delta)
    if (item.type !== 'frame') continue
    for (const child of frameChildren(items, item)) {
      if (selected.has(child.id) || deltas.has(child.id)) continue
      deltas.set(child.id, delta)
    }
  }
  return deltas
}

export function alignObjects(items: Item[], ids: string[], kind: ObjectAlign): Item[] {
  const deltas = collectAlignMoves(items, ids, (_item, box, union) => {
    if (kind === 'left') return { x: union.x - box.x, y: 0 }
    if (kind === 'center') return { x: union.x + union.w / 2 - (box.x + box.w / 2), y: 0 }
    if (kind === 'right') return { x: union.x + union.w - (box.x + box.w), y: 0 }
    if (kind === 'top') return { x: 0, y: union.y - box.y }
    if (kind === 'middle') return { x: 0, y: union.y + union.h / 2 - (box.y + box.h / 2) }
    return { x: 0, y: union.y + union.h - (box.y + box.h) }
  })
  return deltas ? shiftSelection(items, deltas) : items
}

export function distributeObjects(items: Item[], ids: string[], axis: DistributeAxis): Item[] {
  const picked = selectedBoxes(items, ids)
  if (picked.length < 3) return items
  const ranked = [...picked].sort((a, b) => {
    const ba = itemBounds(a, items)
    const bb = itemBounds(b, items)
    return axis === 'horizontal' ? ba.x + ba.w / 2 - (bb.x + bb.w / 2) : ba.y + ba.h / 2 - (bb.y + bb.h / 2)
  })
  const first = itemBounds(ranked[0], items)
  const last = itemBounds(ranked[ranked.length - 1], items)
  const span = axis === 'horizontal' ? last.x + last.w - first.x : last.y + last.h - first.y
  const size = ranked.reduce((sum, item) => {
    const box = itemBounds(item, items)
    return sum + (axis === 'horizontal' ? box.w : box.h)
  }, 0)
  const gap = (span - size) / (ranked.length - 1)
  const deltas = new Map<string, Point>()
  const selected = new Set(picked.map((item) => item.id))
  let cursor = axis === 'horizontal' ? first.x : first.y
  ranked.forEach((item, index) => {
    const box = itemBounds(item, items)
    const delta = axis === 'horizontal' ? { x: cursor - box.x, y: 0 } : { x: 0, y: cursor - box.y }
    if (index > 0 && index < ranked.length - 1) deltas.set(item.id, delta)
    else deltas.set(item.id, { x: 0, y: 0 })
    if (item.type === 'frame' && (delta.x || delta.y) && index > 0 && index < ranked.length - 1) {
      for (const child of frameChildren(items, item)) {
        if (selected.has(child.id) || deltas.has(child.id)) continue
        deltas.set(child.id, delta)
      }
    }
    cursor += (axis === 'horizontal' ? box.w : box.h) + gap
  })
  return shiftSelection(items, deltas)
}

export function toggleLocked(items: Item[], ids: string[]) {
  const picked = items.filter((item) => ids.includes(item.id))
  if (!picked.length) return items
  const lock = picked.some((item) => !item.locked)
  return items.map((item) => {
    if (!ids.includes(item.id)) return item
    if (lock) return { ...item, locked: true }
    const next = { ...item }
    delete next.locked
    return next
  })
}

export function groupItems(items: Item[], ids: string[]) {
  const members = expandGroupIds(items, ids)
  if (members.size < 2) return items
  const groupId = uid()
  return items.map((item) => (members.has(item.id) ? { ...item, groupId } : item))
}

export function ungroupItems(items: Item[], ids: string[]) {
  const members = expandGroupIds(items, ids)
  const groups = new Set(items.filter((item) => members.has(item.id) && item.groupId).map((item) => item.groupId!))
  if (!groups.size) return items
  return items.map((item) => {
    if (!item.groupId || !groups.has(item.groupId)) return item
    const next = { ...item }
    delete next.groupId
    return next
  })
}

function resizeImage<T extends ImageItem | VideoItem>(item: T, handle: Handle, dx: number, dy: number): T {
  const ratio = item.w / Math.max(1, item.h)
  let w = item.w
  let h = item.h
  if (handle.includes('e')) w += dx
  if (handle.includes('w')) w -= dx
  if (handle.includes('s')) h += dy
  if (handle.includes('n')) h -= dy
  const sx = w / item.w
  const sy = h / item.h
  const edgeX = handle === 'e' || handle === 'w'
  const edgeY = handle === 'n' || handle === 's'
  const scale = edgeX ? sx : edgeY ? sy : Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy
  const nextW = Math.min(8000, Math.max(32, item.w * Math.max(scale, 0)))
  const nextH = Math.min(8000, Math.max(32, nextW / ratio))
  let x = item.x
  let y = item.y
  if (handle.includes('w')) x = item.x + item.w - nextW
  else if (!handle.includes('e')) x = item.x + (item.w - nextW) / 2
  if (handle.includes('n')) y = item.y + item.h - nextH
  else if (!handle.includes('s')) y = item.y + (item.h - nextH) / 2
  return { ...item, x, y, w: nextW, h: nextH }
}

function resizeRect(item: Item, handle: Handle, dx: number, dy: number) {
  const limits = item.type === 'table'
    ? { minW: Math.min(item.w, MIN_TRACK.col * item.cols), minH: Math.min(item.h, MIN_TRACK.row * item.rows) }
    : minSize(item.type)
  let { x, y, w, h } = item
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
  if (w < limits.minW) {
    if (handle.includes('w')) x -= limits.minW - w
    w = limits.minW
  }
  if (h < limits.minH) {
    if (handle.includes('n')) y -= limits.minH - h
    h = limits.minH
  }
  return { x, y, w: Math.min(w, 8000), h: Math.min(h, 8000) }
}

function resizePlain(item: Item, handle: Handle, dx: number, dy: number): Item {
  if (item.type === 'image' || item.type === 'video') return resizeImage(item, handle, dx, dy)
  if (item.type === 'text') return resizeText(item, handle, dx, dy)
  return { ...item, ...resizeRect(item, handle, dx, dy) }
}

function unrotateDelta(dx: number, dy: number, deg: number) {
  const rad = (-deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
}

function oppositePoint(item: Item, handle: Handle): Point {
  const { x, y, w, h } = item
  const cx = x + w / 2
  const cy = y + h / 2
  if (handle === 'e') return { x, y: cy }
  if (handle === 'w') return { x: x + w, y: cy }
  if (handle === 's') return { x: cx, y }
  if (handle === 'n') return { x: cx, y: y + h }
  if (handle === 'se') return { x, y }
  if (handle === 'nw') return { x: x + w, y: y + h }
  if (handle === 'ne') return { x, y: y + h }
  return { x: x + w, y }
}

function pinOpposite<T extends Item>(start: T, next: T, handle: Handle): T {
  const rot = start.rotation || 0
  const before = rotatePoint(oppositePoint(start, handle), { x: start.x + start.w / 2, y: start.y + start.h / 2 }, rot)
  const after = rotatePoint(oppositePoint(next, handle), { x: next.x + next.w / 2, y: next.y + next.h / 2 }, next.rotation || rot)
  return { ...next, x: next.x + before.x - after.x, y: next.y + before.y - after.y }
}

export function resizeBox(item: Item, handle: Handle, dx: number, dy: number): Item {
  if (item.type === 'arrow' || item.type === 'path') return item
  const rot = item.rotation || 0
  const delta = rot ? unrotateDelta(dx, dy, rot) : { x: dx, y: dy }
  const resized = resizePlain(item, handle, delta.x, delta.y)
  const next = rot ? pinOpposite(item, resized, handle) : resized
  if (next.type !== 'rect' && next.type !== 'ellipse' && next.type !== 'diamond') return next
  if (item.type !== 'rect' && item.type !== 'ellipse' && item.type !== 'diamond') return next
  const scale = Math.min(next.w / Math.max(1, item.w), next.h / Math.max(1, item.h))
  const cap = item.fontCap ?? item.fontSize
  return fitShapeFont({
    ...next,
    fontCap: Math.min(96, Math.max(8, Math.round(cap * scale))),
    fontSize: Math.min(96, Math.max(8, Math.round(item.fontSize * scale))),
  })
}

export function rotateItem(item: Item, deltaDeg: number): Item {
  if (!deltaDeg) return item
  if (item.type === 'arrow') {
    const center = { x: (item.x + item.x2) / 2, y: (item.y + item.y2) / 2 }
    const start = rotatePoint({ x: item.x, y: item.y }, center, deltaDeg)
    const end = rotatePoint({ x: item.x2, y: item.y2 }, center, deltaDeg)
    return { ...item, x: start.x, y: start.y, x2: end.x, y2: end.y, from: undefined, to: undefined }
  }
  if (item.type === 'path') {
    const bounds = boundsOfPoints(item.points)
    const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
    const points = item.points.map((point) => rotatePoint(point, center, deltaDeg))
    const next = boundsOfPoints(points)
    return { ...item, points, x: next.x, y: next.y, w: next.w, h: next.h }
  }
  const total = (((item.rotation || 0) + deltaDeg) % 360 + 360) % 360
  const rotation = total < 0.05 || total > 359.95 ? 0 : Math.round(total * 10) / 10
  if (!rotation) {
    const copy = { ...item }
    delete copy.rotation
    return copy
  }
  return { ...item, rotation }
}

export function applyStyle(item: Item, patch: StylePatch): Item {
  if (item.type === 'sticky') {
    if (!patch.sticky && patch.fontSize === undefined && !patch.fontFamily && !patch.alignX && !patch.alignY) return item
    return { ...item, color: patch.sticky ?? item.color, fontSize: patch.fontSize ?? item.fontSize, fontFamily: patch.fontFamily ?? item.fontFamily, alignX: patch.alignX ?? item.alignX, alignY: patch.alignY ?? item.alignY }
  }
  if (item.type === 'notion') return item
  if (item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
    if (!patch.fill && !patch.stroke && patch.fontSize === undefined && !patch.fontFamily && !patch.alignX && !patch.alignY) return item
    return fitShapeFont({
      ...item,
      fill: patch.fill ?? item.fill,
      stroke: patch.stroke ?? (patch.fill === 'transparent' ? '#221E1A' : item.stroke),
      fontSize: patch.fontSize ?? item.fontSize,
      fontFamily: patch.fontFamily ?? item.fontFamily,
      ...(patch.fontSize !== undefined ? { fontCap: patch.fontSize } : {}),
      alignX: patch.alignX ?? item.alignX,
      alignY: patch.alignY ?? item.alignY,
    })
  }
  if (item.type === 'text') {
    if (!patch.textColor && patch.fontSize === undefined && !patch.fontFamily && !patch.alignX && !patch.alignY) return item
    return fitTextItem({
      ...item,
      color: patch.textColor ?? item.color,
      fontSize: patch.fontSize ?? item.fontSize,
      fontFamily: patch.fontFamily ?? item.fontFamily,
      alignX: patch.alignX ?? item.alignX,
      alignY: patch.alignY ?? item.alignY,
    })
  }
  if (item.type === 'path' && (patch.stroke || patch.strokeWidth || patch.penStyle)) {
    return { ...item, stroke: patch.stroke ?? item.stroke, strokeWidth: patch.strokeWidth ?? item.strokeWidth, penStyle: patch.penStyle ?? item.penStyle }
  }
  if (item.type === 'arrow' && (patch.stroke || patch.strokeWidth)) {
    return { ...item, stroke: patch.stroke ?? item.stroke, strokeWidth: patch.strokeWidth ?? item.strokeWidth }
  }
  if (item.type === 'frame' && patch.stroke) return { ...item, color: patch.stroke }
  if (item.type === 'mind') {
    if (!patch.fill && !patch.stroke && patch.fontSize === undefined && !patch.fontFamily) return item
    const anchor = mindAnchor(item)
    return refitMind({
      ...item,
      fill: patch.fill === 'transparent' ? item.fill : patch.fill ?? item.fill,
      stroke: patch.stroke ?? item.stroke,
      fontSize: patch.fontSize ?? item.fontSize,
      fontFamily: patch.fontFamily ?? item.fontFamily,
    }, anchor)
  }
  if (item.type === 'table') {
    if (!patch.fill && !patch.stroke && patch.fontSize === undefined && !patch.fontFamily && !patch.alignX && !patch.alignY) return item
    return {
      ...item,
      fill: patch.fill ?? item.fill,
      stroke: patch.stroke ?? (patch.fill === 'transparent' ? '#221E1A' : item.stroke),
      fontSize: patch.fontSize ?? item.fontSize,
      fontFamily: patch.fontFamily ?? item.fontFamily,
      alignX: patch.alignX ?? item.alignX,
      alignY: patch.alignY ?? item.alignY,
    }
  }
  return item
}

export function writeTableCell(item: Extract<Item, { type: 'table' }>, row: number, col: number, value: string) {
  const cells = item.cells.slice()
  cells[row * item.cols + col] = value.slice(0, 2000)
  return { ...item, cells }
}

export function paintTableCell(item: Extract<Item, { type: 'table' }>, row: number, col: number, color: string) {
  return paintTableCells(item, [{ row, col }], color)
}

export function paintTableCells(item: Table, cells: TableCell[], color: string) {
  const cellFills = item.cellFills.slice()
  for (const { row, col } of cells) cellFills[row * item.cols + col] = color === 'transparent' ? '' : color
  return { ...item, cellFills }
}

export function tableCellFill(item: Extract<Item, { type: 'table' }>, index: number) {
  return item.cellFills[index] || ''
}

type Table = Extract<Item, { type: 'table' }>

export function insertTableTrack(item: Table, axis: TableAxis, index: number) {
  const count = axis === 'col' ? item.cols : item.rows
  if (index < 0 || index > count || !Number.isInteger(index)) return item
  return axis === 'col'
    ? resizeTable(item, item.rows, item.cols + 1, index)
    : resizeTable(item, item.rows + 1, item.cols, index)
}

export function deleteTableTracks(item: Table, axis: TableAxis, indices: number[]) {
  const count = axis === 'col' ? item.cols : item.rows
  if (item.locked || !indices.length || indices.some(i => !Number.isInteger(i) || i < 0 || i >= count)) return item
  const removed = new Set(indices)
  if (removed.size >= count) return item
  const keep = (key: TableAxis, length: number) =>
    Array.from({ length }, (_, i) => i).filter(i => key !== axis || !removed.has(i))
  return remapTable(item, keep('row', item.rows), keep('col', item.cols))
}

export function resizeTable(item: Table, nextRows: number, nextCols: number, insertAt?: number) {
  const rows = Math.min(TABLE_MAX_ROWS, Math.max(1, Math.round(nextRows)))
  const cols = Math.min(TABLE_MAX_COLS, Math.max(1, Math.round(nextCols)))
  if (rows === item.rows && cols === item.cols) return item
  function sourceIndices(before: number, after: number) {
    const indices = Array.from({ length: Math.min(before, after) }, (_, i) => i)
    if (after > before) indices.splice(insertAt ?? before, 0, ...Array<number>(after - before).fill(-1))
    return indices
  }
  return remapTable(item, sourceIndices(item.rows, rows), sourceIndices(item.cols, cols))
}

export function copyTableCells(item: Table, cells: TableCell[]) {
  function span(values: number[]) {
    const first = Math.min(...values)
    return Array.from({ length: Math.max(...values) - first + 1 }, (_, i) => first + i)
  }
  const selected = new Set(cells.map(cell => cellIndex(item, cell)))
  return remapTable(item, span(cells.map(c => c.row)), span(cells.map(c => c.col)), selected)
}

function remapTable(item: Table, rowMap: number[], colMap: number[], selected?: Set<number>) {
  const indices = rowMap.flatMap(row => colMap.map(col => {
    const index = cellIndex(item, { row, col })
    return selected && !selected.has(index) ? -1 : index
  }))
  const { widths, heights } = tableLayout(item)
  return withTableSizes({
    ...item, rows: rowMap.length, cols: colMap.length,
    cells: indices.map(i => item.cells[i] ?? ''),
    cellFills: indices.map(i => item.cellFills[i] ?? ''),
    cellMarks: item.cellMarks && indices.map(i => item.cellMarks?.[i] ?? null),
    cellMedia: indices.map(i => item.cellMedia[i] ?? null),
  }, colMap.map(i => widths[i] ?? item.w / item.cols), rowMap.map(i => heights[i] ?? item.h / item.rows))
}

export function editableField(item: Item): 'text' | 'title' | null {
  if (item.type === 'frame') return 'title'
  if (item.type === 'sticky' || item.type === 'text' || item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond' || item.type === 'table' || item.type === 'mind') {
    return 'text'
  }
  return null
}

export function readEditable(item: Item) {
  if (item.type === 'frame') return item.title
  if (item.type === 'sticky' || item.type === 'text' || item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
    return item.text
  }
  return ''
}

export function writeEditable(item: Item, value: string): Item {
  const next = value.slice(0, 4000)
  if (item.type === 'frame') return { ...item, title: next }
  if (item.type === 'text') return fitTextItem({ ...item, text: next })
  if (item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
    return fitShapeFont({ ...item, text: next })
  }
  if (item.type === 'sticky') {
    return { ...item, text: next }
  }
  return item
}

function remapEnd(end: EndRef | undefined, idMap: Map<string, string>) {
  if (!end) return undefined
  const id = idMap.get(end.id)
  return id ? { id, side: end.side } : undefined
}

export function cloneItems(list: Item[], dx: number, dy: number, zStart: number, all: Item[]): Item[] {
  const idMap = new Map(list.map((item) => [item.id, uid()]))
  const groupMap = new Map<string, string>()
  return list.map((item, index) => {
    const copied = { ...item, id: idMap.get(item.id)!, z: zStart + index }
    delete copied.locked
    if (copied.groupId) {
      if (!groupMap.has(copied.groupId)) groupMap.set(copied.groupId, uid())
      copied.groupId = groupMap.get(copied.groupId)
    }
    const moved = translateItem(copied, dx, dy, false, all)
    if (moved.type === 'arrow' && item.type === 'arrow') {
      const from = remapEnd(item.from, idMap)
      const to = remapEnd(item.to, idMap)
      return { ...moved, from, to }
    }
    if (moved.type === 'table') return { ...moved, cells: [...moved.cells], cellFills: [...moved.cellFills], cellMedia: [...moved.cellMedia] }
    if (moved.type === 'mind') return { ...moved, root: cloneData(moved.root) }
    return moved
  })
}

export function pasteShift(list: Item[], at: Point | null) {
  if (!list.length) return { dx: 28, dy: 28 }
  if (!at) return { dx: 28, dy: 28 }
  const box = boundsUnion(list, list)
  return { dx: at.x - box.x, dy: at.y - box.y }
}

export function withPathPoint(item: Extract<Item, { type: 'path' }>, point: Point) {
  const points = [...item.points, point]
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
  return { ...item, points, x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}
