import { toLocal } from './geometry'
import { readMarks } from './rich'
import type { FontId, MindItem, MindNode, MindSide, Point } from './types'
import { fontStack } from './types'

export const MIND_MAX_NODES = 48
export const MIND_MAX_DEPTH = 4

const GAP_X = 28
const GAP_Y = 8
const PAD_X = 14
const PAD_Y = 7

export interface MindBox {
  id: string
  x: number
  y: number
  w: number
  h: number
  side: MindSide | 'root'
  depth: number
}

export interface MindLink {
  x1: number
  y1: number
  x2: number
  y2: number
  c1: number
  c2: number
}

interface Laid {
  w: number
  h: number
  boxes: MindBox[]
}

function nid() {
  return Math.random().toString(36).slice(2, 10)
}

export function mindLabel(text: string, depth: number) {
  const trimmed = text.trim()
  if (trimmed) return trimmed
  return depth === 0 ? '主题' : '分支'
}

let mindMeasure: CanvasRenderingContext2D | null = null

function measure(node: MindNode, fontSize: number, depth: number, font: string) {
  const label = mindLabel(node.text, depth)
  let width = 0
  if (!mindMeasure && typeof document !== 'undefined') mindMeasure = document.createElement('canvas').getContext('2d')
  if (mindMeasure) {
    mindMeasure.font = `${node.marks?.italic ? 'italic ' : ''}${node.marks?.bold ? 750 : depth === 0 ? 650 : 500} ${fontSize}px ${font}`
    width = mindMeasure.measureText(label).width
  } else {
    for (const ch of label) width += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.56
  }
  return {
    w: Math.min(280, Math.max(depth === 0 ? 92 : 56, width + PAD_X * 2)),
    h: Math.round(Math.max(depth === 0 ? 46 : 32, fontSize * 1.35 + PAD_Y * 2)),
  }
}

function layoutNode(node: MindNode, fontSize: number, side: MindSide, depth: number, font: string): Laid {
  const size = measure(node, fontSize, depth, font)
  const kids = depth >= MIND_MAX_DEPTH ? [] : node.children
  if (!kids.length) {
    return { w: size.w, h: size.h, boxes: [{ id: node.id, x: 0, y: 0, ...size, side, depth }] }
  }
  const laidKids = kids.map((child) => layoutNode(child, fontSize, side, depth + 1, font))
  const kidsH = laidKids.reduce((sum, kid) => sum + kid.h, 0) + GAP_Y * (laidKids.length - 1)
  const kidsW = Math.max(...laidKids.map((kid) => kid.w))
  const h = Math.max(size.h, kidsH)
  const w = size.w + GAP_X + kidsW
  const boxes: MindBox[] = [{ id: node.id, x: side === 'right' ? 0 : w - size.w, y: (h - size.h) / 2, ...size, side, depth }]
  let y = (h - kidsH) / 2
  for (const kid of laidKids) {
    const x = side === 'right' ? size.w + GAP_X : kidsW - kid.w
    for (const box of kid.boxes) boxes.push({ ...box, x: box.x + x, y: box.y + y })
    y += kid.h + GAP_Y
  }
  return { w, h, boxes }
}

export function layoutMind(root: MindNode, fontSize: number, font = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif') {
  const size = measure(root, fontSize, 0, font)
  const right = root.children.filter((child) => child.side !== 'left').map((child) => layoutNode(child, fontSize, 'right', 1, font))
  const left = root.children.filter((child) => child.side === 'left').map((child) => layoutNode(child, fontSize, 'left', 1, font))
  const stackH = (list: Laid[]) => (list.length ? list.reduce((sum, kid) => sum + kid.h, 0) + GAP_Y * (list.length - 1) : 0)
  const stackW = (list: Laid[]) => (list.length ? Math.max(...list.map((kid) => kid.w)) : 0)
  const rightH = stackH(right)
  const leftH = stackH(left)
  const rightW = stackW(right)
  const leftW = stackW(left)
  const h = Math.max(size.h, rightH, leftH, 1)
  const leftGap = left.length ? leftW + GAP_X : 0
  const rightGap = right.length ? GAP_X + rightW : 0
  const boxes: MindBox[] = [{ id: root.id, x: leftGap, y: (h - size.h) / 2, ...size, side: 'root', depth: 0 }]
  const place = (list: Laid[], side: MindSide) => {
    const totalH = side === 'right' ? rightH : leftH
    let y = (h - totalH) / 2
    for (const kid of list) {
      const x = side === 'right' ? leftGap + size.w + GAP_X : leftW - kid.w
      for (const box of kid.boxes) boxes.push({ ...box, x: box.x + x, y: box.y + y })
      y += kid.h + GAP_Y
    }
  }
  place(right, 'right')
  place(left, 'left')
  return { w: leftGap + size.w + rightGap, h, boxes }
}

export function mindLinks(root: MindNode, boxes: MindBox[]): MindLink[] {
  const byId = new Map(boxes.map((box) => [box.id, box]))
  const links: MindLink[] = []
  const walk = (node: MindNode) => {
    const parent = byId.get(node.id)
    if (!parent) return
    for (const child of node.children) {
      const box = byId.get(child.id)
      if (box) {
        const toRight = box.side !== 'left'
        const x1 = toRight ? parent.x + parent.w : parent.x
        const y1 = parent.y + parent.h / 2
        const x2 = toRight ? box.x : box.x + box.w
        const y2 = box.y + box.h / 2
        const bend = Math.max(18, Math.abs(x2 - x1) * 0.42)
        links.push({ x1, y1, x2, y2, c1: toRight ? x1 + bend : x1 - bend, c2: toRight ? x2 - bend : x2 + bend })
      }
      walk(child)
    }
  }
  walk(root)
  return links
}

export function mindCurve(link: MindLink) {
  return `M ${link.x1} ${link.y1} C ${link.c1} ${link.y1}, ${link.c2} ${link.y2}, ${link.x2} ${link.y2}`
}

export function findMindNode(node: MindNode, id: string): MindNode | null {
  if (node.id === id) return node
  for (const child of node.children) {
    const found = findMindNode(child, id)
    if (found) return found
  }
  return null
}

export function mindParentId(node: MindNode, id: string): string | null {
  for (const child of node.children) {
    if (child.id === id) return node.id
    const found = mindParentId(child, id)
    if (found) return found
  }
  return null
}

function countNodes(node: MindNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countNodes(child), 0)
}

function depthOf(node: MindNode, id: string, depth = 0): number | null {
  if (node.id === id) return depth
  for (const child of node.children) {
    const found = depthOf(child, id, depth + 1)
    if (found !== null) return found
  }
  return null
}

export function canGrowMind(root: MindNode, parentId: string) {
  const depth = depthOf(root, parentId)
  return depth !== null && depth < MIND_MAX_DEPTH && countNodes(root) < MIND_MAX_NODES
}

function balance(node: MindNode): MindSide {
  let right = 0
  let left = 0
  for (const child of node.children) {
    if (child.side === 'left') left += 1
    else right += 1
  }
  return right <= left ? 'right' : 'left'
}

function insertChild(node: MindNode, parentId: string, child: MindNode, side: MindSide | undefined, isRoot: boolean): MindNode | null {
  if (node.id === parentId) {
    const next: MindNode = { id: child.id, text: child.text, children: child.children }
    if (isRoot) next.side = side ?? balance(node)
    return { ...node, children: [...node.children, next] }
  }
  let changed = false
  const children = node.children.map((item) => {
    const next = insertChild(item, parentId, child, side, false)
    if (!next) return item
    changed = true
    return next
  })
  return changed ? { ...node, children } : null
}

export function addMindChild(root: MindNode, parentId: string, side?: MindSide) {
  if (!canGrowMind(root, parentId)) return null
  const id = nid()
  const next = insertChild(root, parentId, { id, text: '', children: [] }, side, root.id === parentId)
  return next ? { root: next, id } : null
}

function replaceChildren(node: MindNode, id: string, children: MindNode[]): MindNode {
  if (node.id === id) return { ...node, children }
  return { ...node, children: node.children.map((child) => replaceChildren(child, id, children)) }
}

export function addMindSibling(root: MindNode, id: string) {
  if (id === root.id) return addMindChild(root, root.id)
  if (countNodes(root) >= MIND_MAX_NODES) return null
  const parentId = mindParentId(root, id)
  if (!parentId) return null
  const parent = findMindNode(root, parentId)
  if (!parent) return null
  const index = parent.children.findIndex((child) => child.id === id)
  if (index < 0) return null
  const sibling = parent.children[index]
  const nextId = nid()
  const baby: MindNode = { id: nextId, text: '', children: [], ...(sibling?.side ? { side: sibling.side } : {}) }
  const children = parent.children.slice()
  children.splice(index + 1, 0, baby)
  return { root: replaceChildren(root, parentId, children), id: nextId }
}

export function removeMindNode(root: MindNode, id: string): MindNode | null {
  if (id === root.id) return null
  const strip = (node: MindNode): MindNode => ({
    ...node,
    children: node.children.filter((child) => child.id !== id).map(strip),
  })
  return strip(root)
}

export function writeMindText(root: MindNode, id: string, text: string): MindNode {
  const next = text.replace(/[\r\n]+/g, ' ').slice(0, 80)
  const visit = (node: MindNode): MindNode => {
    if (node.id === id) return { ...node, text: next }
    return { ...node, children: node.children.map(visit) }
  }
  return visit(root)
}

export function mindAnchor(item: { x: number; y: number; root: MindNode; fontSize: number; fontFamily?: FontId }): Point {
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const root = laid.boxes.find((box) => box.id === item.root.id) ?? laid.boxes[0]
  return { x: item.x + root.x + root.w / 2, y: item.y + root.y + root.h / 2 }
}

export function refitMind<T extends { x: number; y: number; w: number; h: number; root: MindNode; fontSize: number; fontFamily?: FontId }>(item: T, anchor?: Point): T {
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const root = laid.boxes.find((box) => box.id === item.root.id) ?? laid.boxes[0]
  const ax = anchor?.x ?? item.x + root.x + root.w / 2
  const ay = anchor?.y ?? item.y + root.y + root.h / 2
  return { ...item, x: ax - root.x - root.w / 2, y: ay - root.y - root.h / 2, w: Math.max(1, laid.w), h: Math.max(1, laid.h) }
}

export function freshMindRoot(): MindNode {
  return {
    id: nid(),
    text: '',
    children: [
      { id: nid(), text: '', side: 'right', children: [] },
      { id: nid(), text: '', side: 'left', children: [] },
    ],
  }
}

function clipNodes(node: MindNode, budget: { left: number }): MindNode | null {
  if (budget.left <= 0) return null
  budget.left -= 1
  const children: MindNode[] = []
  for (const child of node.children) {
    const next = clipNodes(child, budget)
    if (next) children.push(next)
  }
  return { ...node, children }
}

export function normalizeMindRoot(raw: unknown): MindNode {
  const node = readNode(raw, 0) ?? { id: nid(), text: '', children: [] }
  let right = 0
  let left = 0
  const children = node.children.map((child) => {
    const side: MindSide = child.side === 'left' || child.side === 'right' ? child.side : right <= left ? 'right' : 'left'
    if (side === 'left') left += 1
    else right += 1
    return { ...child, side }
  })
  return clipNodes({ ...node, children }, { left: MIND_MAX_NODES }) ?? { id: nid(), text: '', children: [] }
}

function readNode(raw: unknown, depth: number): MindNode | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' && record.id ? record.id.slice(0, 24) : nid()
  const text = typeof record.text === 'string' ? record.text.replace(/[\r\n]+/g, ' ').slice(0, 80) : ''
  const side = record.side === 'left' || record.side === 'right' ? record.side : undefined
  const source = depth >= MIND_MAX_DEPTH || !Array.isArray(record.children) ? [] : record.children
  const children = source.map((child) => readNode(child, depth + 1)).filter((child): child is MindNode => !!child).slice(0, 24)
  return { id, text, children, marks: readMarks(record.marks), ...(side && depth > 0 ? { side } : {}) }
}

export function mindNodeAt(item: MindItem, point: Point) {
  const local = toLocal(item, point)
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const x = local.x - item.x
  const y = local.y - item.y
  let found: MindBox | null = null
  for (const box of laid.boxes) {
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) found = box
  }
  return found
}
