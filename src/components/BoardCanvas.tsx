import { endpoints, padding } from '../flow'
import { RichEditor } from './RichEditor'
import { handleMarkShortcut } from './TextMarks'
import { markStyle } from '../rich'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { useBoard, type BoardApi } from '../context'
import {
  anchorPoint,
  arrowSegments, connectionCenter,
  clamp,
  closestSide,
  contrastInk,
  inkOn,
  boundsOfPoints,
  handlePoints,
  hitTest,
  itemBounds,
  marqueeHits,
  normalizeRect,
  orderedItems,
  resolveEnds,
  rotatePoint,
  rotationOf,
  screenToWorld,
  segmentsToPath,
  snapMove,
  tableCellAt,
  tableDividerAt,
  toLocal,
  unionBounds,
  worldToScreen,
} from '../geometry'
import type { SnapGuide } from '../geometry'
import { paperDots } from '../color'
import { addMindChild, addMindSibling, findMindNode, layoutMind, mindAnchor, mindLabel, mindNodeAt, mindParentId, refitMind, removeMindNode, writeMindText } from '../mind'
import { filesFromDrop } from '../images'
import { rubBoard } from '../ink'
import { cloneItems, createItem, dragRect, editableField, expandGroupIds, expandMoveIds, fitShapeFont, fitTextItem, minSize, nextZ, readEditable, resizeBox, rotateItem, tableCellFill, textForDrag, translateItem, withPathPoint, writeEditable, writeTableCell } from '../model'
import type { ArrowItem, Camera, CellTarget, Handle, Item, Point, Rect, Tool } from '../types'
import { cellIndex, cellPreviewId, fillCells } from '../cellMedia'
import { cellRange, sameCell, toggleCell } from '../cellSelection'
import { penLook } from '../types'
import { fontStack, GRID } from '../types'
import { ItemView } from './ItemView'
import { TableGuides } from './TableGuides'
import { resizeTrack, tableLayout, type Divider } from '../tableLayout'
import type { TableCell, TableItem } from '../types'

type Gesture =
  | { kind: 'cells'; table: TableItem; anchor: TableCell; end: TableCell; previous: TableCell[] }
  | { kind: 'track'; table: TableItem; divider: Divider; origin: Point; start: Item[] }
  | { kind: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | { kind: 'move'; origin: Point; ids: Set<string>; detach: Set<string>; start: Item[]; cloned?: boolean; moved?: boolean }
  | { kind: 'resize'; id: string; handle: Handle; origin: Point; start: Item[] }
  | { kind: 'rotate'; id: string; originAngle: number; start: Item[] }
  | { kind: 'marquee'; origin: Point; current: Point; additive: boolean; base: string[] }
  | { kind: 'draw'; tool: Tool; id: string; origin: Point; moved: boolean }
  | { kind: 'erase'; start: Item[]; erased: Set<string> }
  | { kind: 'rub'; last: Point; radius: number }
  | { kind: 'arrow-end'; id: string; which: 'start' | 'end'; start: Item[] }

const HANDLE_ORDER: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const CURSOR: Record<Handle, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
}

function contentBounds(item: Item, items: Item[]): Rect {
  if (item.type === 'arrow' || item.type === 'path') return itemBounds(item, items)
  return { x: item.x, y: item.y, w: item.w, h: item.h }
}

function pivotOf(item: Item, items: Item[]): Point {
  if (item.type === 'arrow') {
    const { a, b } = resolveEnds(item, items)
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  if (item.type === 'path') {
    const bounds = boundsOfPoints(item.points)
    return { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
  }
  return { x: item.x + item.w / 2, y: item.y + item.h / 2 }
}

function gripPoint(item: Item, items: Item[], cam: Camera): Point {
  const center = worldToScreen(pivotOf(item, items).x, pivotOf(item, items).y, cam)
  const rot = item.type === 'arrow' || item.type === 'path' ? 0 : rotationOf(item)
  const rad = (rot * Math.PI) / 180
  let ux = Math.sin(rad)
  let uy = -Math.cos(rad)
  let anchor = center
  if (item.type === 'arrow') {
    const { a, b } = resolveEnds(item, items)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    ux = -dy / len
    uy = dx / len
    const mid = worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2, cam)
    return { x: mid.x + ux * 22, y: mid.y + uy * 22 }
  }
  if (item.type === 'path') {
    const bounds = boundsOfPoints(item.points)
    anchor = worldToScreen(bounds.x + bounds.w / 2, bounds.y, cam)
  } else {
    const bounds = contentBounds(item, items)
    anchor = rotatePoint(worldToScreen(bounds.x + bounds.w / 2, bounds.y, cam), center, rot)
  }
  const distance = item.type === 'table' ? 44 : 22
  return { x: anchor.x + ux * distance, y: anchor.y + uy * distance }
}

function spunHandles(item: Item, items: Item[], cam: Camera) {
  const raw = handlePoints(contentBounds(item, items), cam)
  const rot = rotationOf(item)
  if (!rot) return raw
  const center = worldToScreen(pivotOf(item, items).x, pivotOf(item, items).y, cam)
  const spun = { ...raw }
  for (const handle of HANDLE_ORDER) spun[handle] = rotatePoint(raw[handle], center, rot)
  return spun
}

type SceneProps = Pick<BoardApi, 'items' | 'background' | 'selection' | 'editingId' | 'editingCell' | 'selectedCells'> & { dropCell?: CellTarget }

const Scene = memo(function Scene(board: SceneProps) {
  const selected = new Set(board.selection)
  return orderedItems(board.items).map(item => {
    if (item.type === 'arrow') {
      const { a, b } = resolveEnds(item, board.items)
      const center=connectionCenter(a,b,item.route)
      const parts = arrowSegments(a,b,item.route)
      return (
        <svg key={item.id} className="ink" style={{ zIndex: item.z }}>
          <g stroke={item.stroke} strokeWidth={item.strokeWidth} strokeLinejoin="round" fill="none">
            <path d={segmentsToPath(parts)} strokeDasharray={item.dashed?'8 6':undefined} />
            {endpoints(parts,item,item.strokeWidth).map(({d,fill},i)=>d && <path key={i} d={d} fill={fill?item.stroke:'none'}/>)}
          </g>
          {item.label && <text x={center.x} y={center.y} textAnchor="middle" dominantBaseline="central" fontSize={14} fill={item.stroke} stroke={board.background} strokeWidth={5} paintOrder="stroke">{item.label}</text>}
        </svg>
      )
    }
    if (item.type === 'path') {
      const look = penLook(item.penStyle, item.strokeWidth)
      return (
        <svg key={item.id} className="ink" style={{ zIndex: item.z }}>
          <polyline
            points={item.points.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none"
            stroke={item.stroke}
            strokeWidth={item.strokeWidth}
            strokeLinecap={look.cap}
            strokeLinejoin={look.join}
            strokeDasharray={look.dash || undefined}
            opacity={look.opacity}
          />
        </svg>
      )
    }
    const activeCell = item.type === 'table' && (item.id === board.editingId || selected.has(item.id)) ? board.editingCell : null
    return <ItemView key={item.id} item={item} background={board.background} selectedCells={activeCell ? board.selectedCells : undefined}
      editing={item.id === board.editingId} cell={activeCell}
      dropCell={board.dropCell?.tableId === item.id ? board.dropCell : undefined} selected={selected.has(item.id)} />
  })
})

export function BoardCanvas() {
  const board = useBoard()
  const gesture = useRef<Gesture | null>(null)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [dropping, setDropping] = useState(false)
  const [dropCell, setDropCell] = useState<CellTarget>()
  const [eraserAt, setEraserAt] = useState<Point | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [hotDivider, setHotDivider] = useState<(Divider & { tableId: string }) | null>(null)
  const [guides, setGuides] = useState<SnapGuide[]>([])
  const [sizeTip, setSizeTip] = useState<{ left: number; top: number; label: string } | null>(null)

  useEffect(() => {
    const el = board.viewportRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (board.editingRef.current) return
      const cam = board.cameraRef.current
      if (event.ctrlKey) {
        const rect = el.getBoundingClientRect()
        const zoom = clamp(cam.zoom * Math.exp(-event.deltaY * 0.0016), 0.15, 2.6)
        const sx = event.clientX - rect.left
        const sy = event.clientY - rect.top
        const world = screenToWorld(sx, sy, cam)
        board.setCamera({ zoom, panX: sx - world.x * zoom, panY: sy - world.y * zoom })
      } else {
        board.setCamera({ ...cam, panX: cam.panX - event.deltaX, panY: cam.panY - event.deltaY })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [board.cameraRef, board.editingRef, board.setCamera, board.viewportRef])

  useEffect(() => {
    if (board.tool !== 'eraser') setEraserAt(null)
  }, [board.tool])

  useEffect(() => {
    if (gesture.current) return
    const tool = board.space ? 'hand' : board.tool
    if (board.viewportRef.current) {
      board.viewportRef.current.style.cursor = tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : tool === 'eraser' ? 'none' : 'crosshair'
    }
  }, [board.space, board.tool, board.viewportRef])

  function localPoint(event: { clientX: number; clientY: number }) {
    const rect = board.viewportRef.current?.getBoundingClientRect()
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
  }

  function worldFrom(event: { clientX: number; clientY: number }) {
    const local = localPoint(event)
    return screenToWorld(local.x, local.y, board.cameraRef.current)
  }

  function tableTarget(point: Point, skip?: Set<string>) {
    const table = hitTest(board.itemsRef.current, point, board.cameraRef.current.zoom, skip)
    if (table?.type !== 'table') return
    const cell = tableCellAt(table, point)
    return { table, cell: { tableId: table.id, ...cell } }
  }

  function movingMedia(g: Extract<Gesture, { kind: 'move' }>, point: Point) {
    if (!g.moved || g.ids.size !== 1) return
    const source = g.start.find(item => g.ids.has(item.id))
    if (!source || (source.type !== 'image' && source.type !== 'video') || source.locked || source.groupId) return
    // Keep connected objects on the canvas so their arrows stay attached.
    if (g.start.some(x => x.type === 'arrow' && (x.from?.id === source.id || x.to?.id === source.id))) return
    const target = tableTarget(point, g.ids)
    if (!target || target.table.locked || target.table.cellMedia[cellIndex(target.table, target.cell)]) return
    return { ...target, source }
  }

  function setCursor(cursor: string) {
    if (board.viewportRef.current) board.viewportRef.current.style.cursor = cursor
  }

  function toolCursor() {
    const tool = board.space ? 'hand' : board.toolRef.current
    if (tool === 'hand') return 'grab'
    if (tool === 'select') return 'default'
    if (tool === 'eraser') return 'none'
    return 'crosshair'
  }

  function bindingAt(point: Point, exclude: string) {
    const items = board.itemsRef.current.filter((item) => item.id !== exclude && item.type !== 'arrow' && item.type !== 'path')
    const hit = hitTest(items, point, board.cameraRef.current.zoom)
    if (!hit) return undefined
    return { id: hit.id, side: closestSide(hit, point) }
  }

  function placeArrowEnd(arrow: ArrowItem, which: 'start' | 'end', point: Point): ArrowItem {
    const binding = bindingAt(point, arrow.id)
    const host = binding ? board.itemsRef.current.find((item) => item.id === binding.id) : undefined
    const at = host && binding ? anchorPoint(host, binding.side) : point
    if (which === 'start') return { ...arrow, x: at.x, y: at.y, from: binding }
    return { ...arrow, x2: at.x, y2: at.y, to: binding }
  }

  function rememberWorld(point: Point) {
    board.lastWorldRef.current = point
  }

  function pickFromHit(hitId: string, shift: boolean) {
    const members = [...expandGroupIds(board.itemsRef.current, [hitId])]
    const current = board.selectionRef.current
    if (shift) {
      const allIn = members.every((id) => current.includes(id))
      return allIn ? current.filter((id) => !members.includes(id)) : Array.from(new Set([...current, ...members]))
    }
    if (members.some((id) => current.includes(id))) return current
    return members
  }

  function hitHandle(sx: number, sy: number) {
    if (board.toolRef.current !== 'select' || board.space || board.selectionRef.current.length !== 1) return null
    const item = board.itemsRef.current.find((it) => it.id === board.selectionRef.current[0])
    if (!item || item.locked) return null
    const cam = board.cameraRef.current
    const grip = gripPoint(item, board.itemsRef.current, cam)
    if (Math.hypot(sx - grip.x, sy - grip.y) <= 10) return { kind: 'rotate' as const, id: item.id }
    if (item.type === 'arrow') {
      const { a, b } = resolveEnds(item, board.itemsRef.current)
      const start = worldToScreen(a.x, a.y, cam)
      const end = worldToScreen(b.x, b.y, cam)
      if (Math.hypot(sx - start.x, sy - start.y) <= 10) return { kind: 'arrow' as const, which: 'start' as const, id: item.id }
      if (Math.hypot(sx - end.x, sy - end.y) <= 10) return { kind: 'arrow' as const, which: 'end' as const, id: item.id }
      return null
    }
    if (item.type === 'path' || item.type === 'mind') return null
    const points = spunHandles(item, board.itemsRef.current, cam)
    for (const handle of HANDLE_ORDER) {
      const point = points[handle]
      if (Math.hypot(sx - point.x, sy - point.y) <= 9) return { kind: 'box' as const, handle, id: item.id }
    }
    return null
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button === 2) return
    const target = event.target as HTMLElement
    if(document.activeElement?.matches('.line-label')) (document.activeElement as HTMLInputElement).blur()
    if (target.closest('.editor, .notion-link, a, input, textarea, .mind-add, .mind-drop')) return
    event.preventDefault()
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* 指针已经结束时，后面的移动事件仍会落到画布上。 */
    }
    if (board.viewOnly) {
      const cam = board.cameraRef.current
      gesture.current = { kind: 'pan', sx: event.clientX, sy: event.clientY, panX: cam.panX, panY: cam.panY }
      setCursor('grabbing')
      return
    }
    if (board.editingRef.current) {
      board.commitEdit()
      board.setEditingId(null)
    }
    const local = localPoint(event)
    const world = screenToWorld(local.x, local.y, board.cameraRef.current)
    rememberWorld(world)
    const tool = board.space || event.button === 1 ? 'hand' : board.toolRef.current

    if (tool === 'hand') {
      const cam = board.cameraRef.current
      gesture.current = { kind: 'pan', sx: event.clientX, sy: event.clientY, panX: cam.panX, panY: cam.panY }
      setCursor('grabbing')
      return
    }

    if (tool === 'trash') {
      board.beginGesture()
      const hit = hitTest(board.itemsRef.current, world, board.cameraRef.current.zoom)
      if (hit?.locked) {
        board.toast('先解锁，再删除')
        board.commitGesture()
        return
      }
      const erased = new Set(hit ? [hit.id] : [])
      gesture.current = { kind: 'erase', start: board.itemsRef.current, erased }
      if (hit) board.preview(board.itemsRef.current.filter((item) => item.id !== hit.id))
      return
    }

    if (tool === 'eraser') {
      const radius = 18 / board.cameraRef.current.zoom
      board.beginGesture()
      gesture.current = { kind: 'rub', last: world, radius }
      setEraserAt(local)
      board.preview(rubBoard(board.itemsRef.current, world, world, radius))
      return
    }

    if (tool === 'select') {
      const hit = hitTest(board.itemsRef.current, world, board.cameraRef.current.zoom)
      const toggle = event.ctrlKey || event.metaKey
      const current = board.selectionRef.current
      const sameTable = current.length === 1 && current[0] === hit?.id
      if (hit?.type === 'table' && !hit.locked && !hit.groupId && !event.altKey &&
        (toggle || (event.shiftKey && (sameTable || !current.length)))) {
        const previous = sameTable ? board.selectedCells : []
        const end = tableCellAt(hit, world)
        const anchor = previous[0] ?? end
        const cells = event.shiftKey ? cellRange(anchor, end) : toggleCell(previous, end)
        board.setSelection(cells.length ? [hit.id] : [])
        board.setSelectedCells(cells)
        setHotDivider(null)
        if (event.shiftKey) gesture.current = { kind: 'cells', table: hit, anchor, end, previous }
        setCursor('crosshair')
        return
      }
      const handle = hitHandle(local.x, local.y)
      if (handle?.kind === 'rotate') {
        const item = board.itemsRef.current.find((it) => it.id === handle.id)
        const center = item ? pivotOf(item, board.itemsRef.current) : world
        board.beginGesture()
        gesture.current = { kind: 'rotate', id: handle.id, originAngle: Math.atan2(world.y - center.y, world.x - center.x), start: board.itemsRef.current }
        setCursor('grabbing')
        return
      }
      if (handle?.kind === 'box') {
        board.beginGesture()
        gesture.current = { kind: 'resize', id: handle.id, handle: handle.handle, origin: world, start: board.itemsRef.current }
        setCursor(CURSOR[handle.handle])
        return
      }
      if (handle?.kind === 'arrow') {
        board.beginGesture()
        gesture.current = { kind: 'arrow-end', id: handle.id, which: handle.which, start: board.itemsRef.current }
        setCursor('crosshair')
        return
      }
      if (hit) {
        const divider = !event.shiftKey && !event.altKey && tableDividerAt(hit, world, board.cameraRef.current.zoom)
        if (hit.type === 'table' && divider) {
          board.setSelection([hit.id])
          board.setEditingCell(null)
          board.beginGesture()
          gesture.current = { kind: 'track', table: hit, divider, origin: toLocal(hit, world), start: board.itemsRef.current }
          setHotDivider({ ...divider, tableId: hit.id })
          setCursor(divider.axis + '-resize')
          return
        }
        const ids = pickFromHit(hit.id, event.shiftKey)
        board.setSelection(ids)
        board.selectionRef.current = ids
        if (hit.type === 'table' && ids.length === 1) board.setEditingCell(tableCellAt(hit, world))
        else board.setEditingCell(null)
        if (event.altKey) {
          const members = expandGroupIds(board.itemsRef.current, ids)
          const picked = board.itemsRef.current.filter((item) => members.has(item.id))
          const copies = cloneItems(picked, 0, 0, nextZ(board.itemsRef.current), board.itemsRef.current)
          const start = [...board.itemsRef.current, ...copies]
          const copyIds = copies.map((item) => item.id)
          board.beginGesture()
          board.preview(start)
          board.setSelection(copyIds)
          board.selectionRef.current = copyIds
          gesture.current = {
            kind: 'move',
            origin: world,
            ids: expandMoveIds(start, copyIds),
            detach: new Set(copyIds.filter((id) => start.find((item) => item.id === id)?.type === 'arrow')),
            start,
            cloned: true,
          }
          setCursor('move')
          return
        }
        const moveIds = expandMoveIds(board.itemsRef.current, ids)
        if (!moveIds.size) {
          board.toast('锁定的对象要先解锁才能移动')
          return
        }
        const detach = new Set(ids.filter((id) => board.itemsRef.current.find((item) => item.id === id)?.type === 'arrow'))
        board.beginGesture()
        gesture.current = {
          kind: 'move',
          origin: world,
          ids: moveIds,
          detach,
          start: board.itemsRef.current,
        }
        setCursor('move')
        return
      }
      if (!event.shiftKey) {
        board.setSelection([])
        board.selectionRef.current = []
        board.setEditingCell(null)
      }
      gesture.current = {
        kind: 'marquee',
        origin: world,
        current: world,
        additive: event.shiftKey,
        base: event.shiftKey ? board.selectionRef.current : [],
      }
      setMarquee({ x: world.x, y: world.y, w: 0, h: 0 })
      return
    }

    const id = crypto.randomUUID().slice(0, 8)
    let created = createItem(tool, world, id, board.itemsRef.current.reduce((max, item) => Math.max(max, item.z), 0) + 1, board.prefsRef.current)
    if (!created) return
    if (created.type === 'arrow') {
      created = placeArrowEnd(created, 'start', world)
      created = { ...created, x2: created.x, y2: created.y }
    }
    board.beginGesture()
    board.preview([...board.itemsRef.current, created])
    board.setSelection([id])
    board.selectionRef.current = [id]
    gesture.current = { kind: 'draw', tool, id, origin: world, moved: false }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current
    // The world point under the pointer stays fixed while panning.
    if (g?.kind === 'pan') {
      board.setCamera({
        ...board.cameraRef.current,
        panX: g.panX + (event.clientX - g.sx),
        panY: g.panY + (event.clientY - g.sy),
      })
      return
    }
    const local = localPoint(event)
    const world = screenToWorld(local.x, local.y, board.cameraRef.current)
    rememberWorld(world)
    if (!g) {
      const active = board.space ? 'hand' : board.toolRef.current
      if (active === 'hand') {
        setCursor('grab')
        if (hoverId) setHoverId(null)
        return
      }
      if (active === 'eraser') {
        setEraserAt(local)
        setCursor('none')
        return
      }
      if (eraserAt) setEraserAt(null)
      if (active === 'select') {
        const handle = hitHandle(local.x, local.y)
        const hover = hitTest(board.itemsRef.current, world, board.cameraRef.current.zoom)
        const pickingCells = hover?.type === 'table' && !hover.locked && !hover.groupId && !board.viewOnly &&
          !event.altKey && (event.shiftKey || event.ctrlKey || event.metaKey)
        const divider = hover && !board.viewOnly && !handle && !pickingCells && !event.shiftKey && !event.altKey && tableDividerAt(hover, world, board.cameraRef.current.zoom)
        setHotDivider(divider ? { ...divider, tableId: hover.id } : null)
        setHoverId(hover && !board.selectionRef.current.includes(hover.id) ? hover.id : null)
        if (pickingCells) setCursor('crosshair')
        else if (handle?.kind === 'rotate') setCursor('grab')
        else if (handle?.kind === 'box') setCursor(CURSOR[handle.handle])
        else if (handle?.kind === 'arrow') setCursor('crosshair')
        else if (divider) setCursor(divider.axis + '-resize')
        else if (hover) setCursor(hover.locked ? 'default' : 'move')
        else setCursor('default')
      } else {
        if (hoverId) setHoverId(null)
        setCursor(toolCursor())
      }
      return
    }
    if (g.kind === 'cells') {
      const end = tableCellAt(g.table, world)
      if (!sameCell(end, g.end)) {
        g.end = end
        board.setSelectedCells(cellRange(g.anchor, end))
      }
      return
    }
    if (g.kind === 'track') {
      const point = toLocal(g.table, world)
      const column = g.divider.axis === 'col'
      const delta = column ? point.x - g.origin.x : point.y - g.origin.y
      const next = resizeTrack(g.table, g.divider, delta)
      board.preview(g.start.map(item => item.id === next.id ? next : item))
      const layout = tableLayout(next)
      const size = (column ? layout.widths : layout.heights)[g.divider.index]
      setSizeTip({ left: local.x + 16, top: local.y + 18, label: (column ? '列宽 ' : '行高 ') + Math.round(size) })
      return
    }
    if (g.kind === 'move') {
      let dx = world.x - g.origin.x
      let dy = world.y - g.origin.y
      if (Math.hypot(dx, dy) > 2 / board.cameraRef.current.zoom) g.moved = true
      const moved = g.start.map((item) => (g.ids.has(item.id) ? translateItem(item, dx, dy, g.detach.has(item.id), g.start) : item))
      const moving = moved.filter((item) => g.ids.has(item.id))
      setDropCell(movingMedia(g, world)?.cell)
      const others = g.start.filter((item) => !g.ids.has(item.id)).map((item) => itemBounds(item, g.start))
      if (moving.length) {
        const snap = snapMove(unionBounds(moving), others, board.cameraRef.current.zoom)
        dx += snap.dx
        dy += snap.dy
        setGuides(snap.guides)
      }
      board.preview(g.start.map((item) => (g.ids.has(item.id) ? translateItem(item, dx, dy, g.detach.has(item.id), g.start) : item)))
      return
    }
    if (g.kind === 'resize') {
      const dx = world.x - g.origin.x
      const dy = world.y - g.origin.y
      const next = g.start.map((item) => (item.id === g.id ? resizeBox(item, g.handle, dx, dy) : item))
      board.preview(next)
      const sized = next.find((item) => item.id === g.id)
      if (sized && sized.type !== 'arrow' && sized.type !== 'path') {
        setSizeTip({ left: local.x + 16, top: local.y + 18, label: `${Math.round(sized.w)} × ${Math.round(sized.h)}` })
      }
      return
    }
    if (g.kind === 'rotate') {
      const item = g.start.find((it) => it.id === g.id)
      if (!item) return
      const center = pivotOf(item, g.start)
      const angle = Math.atan2(world.y - center.y, world.x - center.x)
      let delta = ((angle - g.originAngle) * 180) / Math.PI
      const base = item.type === 'arrow' || item.type === 'path' ? 0 : item.rotation || 0
      const total = base + delta
      const step = event.shiftKey ? 15 : 90
      const snapped = Math.round(total / step) * step
      if (event.shiftKey || Math.abs(total - snapped) <= 4) delta = snapped - base
      board.preview(g.start.map((it) => (it.id === g.id ? rotateItem(it, delta) : it)))
      return
    }
    if (g.kind === 'arrow-end') {
      board.preview(
        g.start.map((item) => (item.id === g.id && item.type === 'arrow' ? placeArrowEnd(item, g.which, world) : item)),
      )
      return
    }
    if (g.kind === 'marquee') {
      g.current = world
      setMarquee(normalizeRect(g.origin.x, g.origin.y, world.x, world.y))
      return
    }
    if (g.kind === 'erase') {
      const hit = hitTest(g.start, world, board.cameraRef.current.zoom)
      if (hit && !hit.locked) g.erased.add(hit.id)
      board.preview(g.start.filter((item) => !g.erased.has(item.id)))
      return
    }
    if (g.kind === 'rub') {
      const next = rubBoard(board.itemsRef.current, g.last, world, g.radius)
      g.last = world
      setEraserAt(local)
      board.preview(next)
      return
    }
    if (Math.hypot(world.x - g.origin.x, world.y - g.origin.y) > 4 / board.cameraRef.current.zoom) g.moved = true
    const current = board.itemsRef.current.find((item) => item.id === g.id)
    if (!current) return
    if (current.type === 'path') {
      const last = current.points[current.points.length - 1]
      if (!last || Math.hypot(world.x - last.x, world.y - last.y) > 1.4) {
        board.preview(board.itemsRef.current.map((item) => (item.id === g.id && item.type === 'path' ? withPathPoint(item, world) : item)))
      }
      return
    }
    if (current.type === 'arrow') {
      board.preview(board.itemsRef.current.map((item) => (item.id === g.id && item.type === 'arrow' ? placeArrowEnd(item, 'end', world) : item)))
      return
    }
    if (current.type === 'mind') return
    if (!g.moved) return
    const size = minSize(current.type)
    const rect = dragRect(g.origin, world, true, size)
    const next = board.itemsRef.current.map((item) => {
      if (item.id !== g.id) return item
      if (item.type === 'text') return textForDrag(item, rect)
      return { ...item, ...rect }
    })
    board.preview(next)
    const drawn = next.find((item) => item.id === g.id)
    if (drawn && drawn.type !== 'path' && drawn.type !== 'arrow' && drawn.type !== 'mind') {
      setSizeTip({ left: local.x + 16, top: local.y + 18, label: `${Math.round(drawn.w)} × ${Math.round(drawn.h)}` })
    }
  }

  function finishDraw(g: Extract<Gesture, { kind: 'draw' }>) {
    const item = board.itemsRef.current.find((it) => it.id === g.id)
    if (!item) {
      board.commitGesture()
      return
    }
    let kept = true
    if (item.type === 'path' && item.points.length < 2) {
      board.preview(board.itemsRef.current.filter((it) => it.id !== item.id))
      board.setSelection([])
      kept = false
    } else if (item.type === 'arrow' && Math.hypot(item.x2 - item.x, item.y2 - item.y) < 8) {
      board.preview(board.itemsRef.current.filter((it) => it.id !== item.id))
      board.setSelection([])
      kept = false
    } else if (item.type === 'text' && !g.moved) {
      const fitted = fitTextItem(item)
      if (fitted.w !== item.w || fitted.h !== item.h) {
        board.preview(board.itemsRef.current.map((it) => (it.id === item.id ? fitted : it)))
      }
      board.freshEdit.current = item.id
      board.setEditingId(item.id)
    } else if (item.type === 'mind') {
      board.freshEdit.current = item.id
      board.setEditingNode(item.root.id)
      board.setEditingId(item.id)
    } else if (!g.moved && item.type === 'table') {
      board.freshEdit.current = item.id
      board.setEditingCell({ row: 0, col: 0 })
      board.setEditingId(item.id)
    } else if (!g.moved && (item.type === 'sticky' || item.type === 'frame')) {
      board.freshEdit.current = item.id
      board.setEditingId(item.id)
    }
    if (item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
      const fitted = fitShapeFont(item)
      if (fitted.fontSize !== item.fontSize || fitted.fontCap !== item.fontCap) {
        board.preview(board.itemsRef.current.map((it) => (it.id === item.id ? fitted : it)))
      }
    }
    board.commitGesture()
    if (kept && (g.tool === 'sticky' || g.tool === 'text' || g.tool === 'rect' || g.tool === 'ellipse' || g.tool === 'diamond' || g.tool === 'arrow' || g.tool === 'table' || g.tool === 'mind')) {
      board.setTool('select')
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current
    gesture.current = null
    setMarquee(null)
    setGuides([])
    setSizeTip(null)
    setDropCell(undefined)
    setCursor(toolCursor())
    if (!g) return
    if (g.kind === 'pan') return
    if (g.kind === 'cells') {
      if (event.type === 'pointercancel') board.setSelectedCells(g.previous)
      return
    }
    if (g.kind === 'track') {
      setHotDivider(null)
      if (event.type === 'pointercancel') board.preview(g.start)
    }
    if (g.kind === 'marquee') {
      const rect = normalizeRect(g.origin.x, g.origin.y, g.current.x, g.current.y)
      const zoom = board.cameraRef.current.zoom
      if (rect.w > 3 / zoom || rect.h > 3 / zoom) {
        const hits = board.itemsRef.current.filter((item) => marqueeHits(item, rect, board.itemsRef.current)).map((item) => item.id)
        const grouped = [...expandGroupIds(board.itemsRef.current, hits)]
        const next = g.additive ? Array.from(new Set([...g.base, ...grouped])) : grouped
        board.setSelection(next)
        board.selectionRef.current = next
      }
      return
    }
    if (g.kind === 'move' && g.cloned && !g.moved) {
      board.preview(board.itemsRef.current.map((item) => (g.ids.has(item.id) ? translateItem(item, 28, 28, g.detach.has(item.id), board.itemsRef.current) : item)))
    }
    if (g.kind === 'move' && event.type === 'pointerup') {
      const drop = movingMedia(g, worldFrom(event))
      if (drop) {
        const { table, cell, source } = drop
        const result = fillCells(table, cell, [source])
        board.preview(board.itemsRef.current.filter(item => item.id !== source.id)
          .map(item => item.id === table.id ? result.table : item))
        board.setSelection([table.id])
        board.setEditingCell({ row: cell.row, col: cell.col })
      }
    }
    if (g.kind === 'draw') {
      finishDraw(g)
      setCursor(toolCursor())
      return
    }
    if (g.kind === 'erase') {
      board.setSelection((ids) => ids.filter((id) => !g.erased.has(id)))
    }
    if (g.kind === 'rub') {
      const ids = new Set(board.itemsRef.current.map((item) => item.id))
      board.setSelection((selected) => selected.filter((id) => ids.has(id)))
    }
    board.commitGesture()
  }

  function onDoubleClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    if (target.closest('.editor, .notion-link')) return
    const world = worldFrom(event)
    const hit = hitTest(board.itemsRef.current, world, board.cameraRef.current.zoom)
    if (hit?.type === 'table') {
      if (event.shiftKey || event.ctrlKey || event.metaKey) return
      const cell = tableCellAt(hit, world)
      const index = cellIndex(hit, cell)
      const layout = tableLayout(hit)
      const fraction = (toLocal(hit, world).x - hit.x - layout.x[cell.col]) / layout.widths[cell.col]
      if (hit.cellMedia[index] && (board.viewOnly || hit.locked || !hit.cells[index] || fraction < 0.45)) {
        board.setPreview(cellPreviewId(hit, index))
        return
      }
    }
    if (board.viewOnly) {
      if (hit?.type === 'video') board.setPreview(hit.id)
      return
    }
    rememberWorld(world)
    if (hit?.locked) {
      board.setSelection([...expandGroupIds(board.itemsRef.current, [hit.id])])
      board.toast('先解锁，再编辑')
      return
    }
    if (hit?.type === 'video') {
      board.setSelection([hit.id])
      board.setPreview(hit.id)
      return
    }
    if (hit?.type === 'arrow') {
      board.setSelection([hit.id])
      requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.line-label')?.select())
      return
    }
    if (hit?.type === 'mind') {
      const box = mindNodeAt(hit, world)
      if (!box) return
      board.freshEdit.current = null
      board.setSelection([hit.id])
      board.setEditingNode(box.id)
      board.setEditingId(hit.id)
      return
    }
    if (hit?.type === 'table') {
      board.freshEdit.current = null
      board.setSelection([hit.id])
      board.setEditingCell(tableCellAt(hit, world))
      board.setEditingId(hit.id)
      return
    }
    if (!hit || !editableField(hit)) return
    board.freshEdit.current = null
    board.setSelection([hit.id])
    board.setEditingId(hit.id)
  }

  function onContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault()
    if (board.viewOnly) return
    const world = worldFrom(event)
    rememberWorld(world)
    const hit = hitTest(board.itemsRef.current, world, board.cameraRef.current.zoom)
    if (hit && !board.selectionRef.current.includes(hit.id)) {
      const ids = [...expandGroupIds(board.itemsRef.current, [hit.id])]
      board.setSelection(ids)
      board.selectionRef.current = ids
    }
    const cell = hit?.type === 'table' && board.selectionRef.current.length === 1 ? tableCellAt(hit, world) : null
    if (!cell || !hit || !board.selection.includes(hit.id) || !board.selectedCells.some(c => sameCell(c, cell))) {
      board.setEditingCell(cell)
    }
    board.setMenu({ x: event.clientX, y: event.clientY })
  }

  function onDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (board.viewOnly) return
    const types = [...event.dataTransfer.types]
    if (!types.includes('application/x-zhijian-notion') && !types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (types.includes('Files')) {
      const target = tableTarget(worldFrom(event))
      setDropCell(target?.table.locked ? undefined : target?.cell)
    }
    setDropping(true)
  }

  function onDrop(event: ReactDragEvent<HTMLDivElement>) {
    setDropping(false)
    setDropCell(undefined)
    if (board.viewOnly) return
    const raw = event.dataTransfer.getData('application/x-zhijian-notion')
    if (raw) {
      event.preventDefault()
      try {
        const page = JSON.parse(raw) as Parameters<typeof board.acceptNotionPage>[0]
        void board.acceptNotionPage(page, worldFrom(event))
      } catch {
        board.toast('这张页面没有放进来')
      }
      return
    }
    const images = filesFromDrop(event.dataTransfer)
    if (images.length) {
      event.preventDefault()
      const point = worldFrom(event)
      void board.placeImages(images, point, tableTarget(point)?.cell)
      return
    }
    const boardFile = [...event.dataTransfer.files].some((file) => /\.json$/i.test(file.name))
    if (boardFile) return
    if (event.dataTransfer.files.length) board.toast('只能把图片、动图或视频贴到画板上')
  }

  const { camera } = board
  const gap = GRID * camera.zoom
  // Extend the grid one tile past each edge so panning only moves its layer.
  const gridStyle = {
    inset: -gap,
    backgroundImage: `radial-gradient(circle, ${paperDots(board.background)} 1.15px, transparent 1.25px)`,
    backgroundSize: `${gap}px ${gap}px`,
    transform: `translate(${camera.panX % gap}px, ${camera.panY % gap}px)`,
  }
  const editing = board.items.find((item) => item.id === board.editingId) ?? null
  const showFrame = board.tool !== 'pen'
  const selected = useMemo(() => {
    if (!showFrame || !board.selection.length) return []
    const ids = new Set(board.selection)
    return board.items.filter(item => ids.has(item.id))
  }, [board.items, board.selection, showFrame])
  const single = selected.length === 1 ? selected[0] : null

  return (
    <div
      id="board"
      ref={board.viewportRef}
      className={`viewport ${dropping ? 'dropping' : ''}`}
      style={{ backgroundColor: board.background }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => {
        if (!gesture.current) setHotDivider(null)
        setEraserAt(null)
        setHoverId(null)
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDragLeave={() => { setDropping(false); setDropCell(undefined) }}
      onDrop={onDrop}
    >
      {board.dots && <div className="board-grid" style={gridStyle} />}
      <div className="world" style={{ transform: `translate(${camera.panX}px, ${camera.panY}px) scale(${camera.zoom})` }}>
        <Scene items={board.items} background={board.background} selection={board.selection} editingId={board.editingId}
          editingCell={board.editingCell} selectedCells={board.selectedCells} dropCell={dropCell} />
      </div>
      <div className="vignette" />
      <svg className="overlay">
        {marquee && (
          <rect
            x={marquee.x * camera.zoom + camera.panX}
            y={marquee.y * camera.zoom + camera.panY}
            width={marquee.w * camera.zoom}
            height={marquee.h * camera.zoom}
            fill="rgba(196,72,50,0.08)"
            stroke="#C44832"
            strokeDasharray="4 3"
          />
        )}
        {guides.map((guide) =>
          guide.axis === 'x' ? (
            <line
              key={`x-${guide.at}`}
              x1={guide.at * camera.zoom + camera.panX}
              y1={0}
              x2={guide.at * camera.zoom + camera.panX}
              y2={board.viewportRef.current?.clientHeight ?? 800}
              stroke="#C44832"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ) : (
            <line
              key={`y-${guide.at}`}
              x1={0}
              y1={guide.at * camera.zoom + camera.panY}
              x2={board.viewportRef.current?.clientWidth ?? 1200}
              y2={guide.at * camera.zoom + camera.panY}
              stroke="#C44832"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ),
        )}
        {hoverId && !board.selection.includes(hoverId) && (() => {
          const item = board.items.find((entry) => entry.id === hoverId)
          if (!item) return null
          const bounds = contentBounds(item, board.items)
          const screen = worldToScreen(bounds.x, bounds.y, camera)
          const rot = item.type === 'arrow' || item.type === 'path' ? 0 : rotationOf(item)
          const center = worldToScreen(pivotOf(item, board.items).x, pivotOf(item, board.items).y, camera)
          return (
            <rect
              x={screen.x}
              y={screen.y}
              width={bounds.w * camera.zoom}
              height={bounds.h * camera.zoom}
              fill="none"
              stroke="rgba(196,72,50,0.45)"
              strokeWidth="1.2"
              transform={rot ? `rotate(${rot} ${center.x} ${center.y})` : undefined}
            />
          )
        })()}
        {selected.length > 1 && (() => {
          const box = unionBounds(selected)
          const screen = worldToScreen(box.x, box.y, camera)
          return (
            <rect
              x={screen.x}
              y={screen.y}
              width={box.w * camera.zoom}
              height={box.h * camera.zoom}
              fill="none"
              stroke="#C44832"
              strokeWidth="1.2"
              strokeDasharray="5 4"
            />
          )
        })()}
        {selected.map((item) => {
          const bounds = contentBounds(item, board.items)
          const screen = worldToScreen(bounds.x, bounds.y, camera)
          const rot = item.type === 'arrow' || item.type === 'path' ? 0 : rotationOf(item)
          const center = worldToScreen(pivotOf(item, board.items).x, pivotOf(item, board.items).y, camera)
          return (
            <rect
              key={item.id}
              x={screen.x}
              y={screen.y}
              width={bounds.w * camera.zoom}
              height={bounds.h * camera.zoom}
              fill="none"
              stroke="#C44832"
              strokeWidth="1.5"
              strokeDasharray={item.locked ? '4 3' : undefined}
              transform={rot ? `rotate(${rot} ${center.x} ${center.y})` : undefined}
            />
          )
        })}
        {selected.filter((item) => item.locked).map((item) => {
          const bounds = contentBounds(item, board.items)
          const screen = worldToScreen(bounds.x + bounds.w, bounds.y, camera)
          return (
            <g key={`lock-${item.id}`} transform={`translate(${screen.x - 8} ${screen.y - 8})`}>
              <rect x="-7" y="-7" width="14" height="14" rx="3" fill="#F7F3EC" stroke="#C44832" strokeWidth="1.2" />
              <path d="M-3 -1.2 V-3.1 A3 3 0 0 1 3 -3.1 V-1.2" fill="none" stroke="#C44832" strokeWidth="1.2" />
              <rect x="-3.4" y="-1.2" width="6.8" height="5.2" rx="1" fill="#C44832" />
            </g>
          )
        })}
        {single && !single.locked && single.type !== 'path' && single.type !== 'arrow' && single.type !== 'mind' &&
          HANDLE_ORDER.map((handle) => {
            const point = spunHandles(single, board.items, camera)[handle]
            return <rect key={handle} x={point.x - 4.5} y={point.y - 4.5} width="9" height="9" rx="2" fill="#fff" stroke="#C44832" strokeWidth="1.5" />
          })}
        {single && !single.locked && (() => {
          const grip = gripPoint(single, board.items, camera)
          const bounds = contentBounds(single, board.items)
          const center = worldToScreen(pivotOf(single, board.items).x, pivotOf(single, board.items).y, camera)
          const anchor = single.type === 'arrow'
            ? center
            : single.type === 'path'
              ? worldToScreen(bounds.x + bounds.w / 2, bounds.y, camera)
              : rotatePoint(worldToScreen(bounds.x + bounds.w / 2, bounds.y, camera), center, rotationOf(single))
          return (
            <g key="rotate">
              <line x1={anchor.x} y1={anchor.y} x2={grip.x} y2={grip.y} stroke="#C44832" strokeWidth="1.5" />
              <circle cx={grip.x} cy={grip.y} r="6" fill="#fff" stroke="#C44832" strokeWidth="1.5" />
            </g>
          )
        })()}
        {single && !single.locked && single.type === 'arrow' &&
          (['start', 'end'] as const).map((which) => {
            const ends = resolveEnds(single, board.items)
            const point = worldToScreen(which === 'start' ? ends.a.x : ends.b.x, which === 'start' ? ends.a.y : ends.b.y, camera)
            return <circle key={which} cx={point.x} cy={point.y} r="5.5" fill="#fff" stroke="#C44832" strokeWidth="1.5" />
          })}
      </svg>
      {single?.type === 'table' && !single.locked && !single.groupId && !board.viewOnly && board.tool === 'select' && !board.space &&
        <TableGuides table={single} active={hotDivider?.tableId === single.id ? hotDivider : null} />}
      {editing && editableField(editing) && <BoardEditor item={editing} camera={camera} />}
      {sizeTip && (
        <div className="size-tip" style={{ left: sizeTip.left, top: sizeTip.top }}>
          {sizeTip.label}
        </div>
      )}
      {dropping && <div className="drop-hint">松开，放进画板</div>}
      {eraserAt && board.tool === 'eraser' && !board.space && (
        <div className="eraser-cursor" style={{ left: eraserAt.x, top: eraserAt.y }} />
      )}
    </div>
  )
}

function BoardEditor({ item, camera }: { item: Item; camera: Camera }) {
  const board = useBoard()
  const ref = useRef<HTMLTextAreaElement>(null)
  const moving = useRef(false)
  const cell = item.type === 'table' ? board.editingCell ?? { row: 0, col: 0 } : null
  const nodeId = item.type === 'mind' ? board.editingNode ?? item.root.id : null
  const mindNow = () => {
    const current = board.itemsRef.current.find((entry) => entry.id === item.id && entry.type === 'mind')
    return current && current.type === 'mind' ? current : null
  }
  const openMind = (next: Extract<Item, { type: 'mind' }>, nextNode: string) => {
    moving.current = true
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id ? next : entry)))
    board.freshEdit.current = item.id
    board.setEditingNode(nextNode)
    board.setEditingId(item.id)
  }
  const alignY = 'alignY' in item ? item.alignY : 'top'
  const stepCell = (dRow: number, dCol: number) => {
    if (item.type !== 'table' || !cell) return false
    let row = cell.row + dRow
    let col = cell.col + dCol
    if (dRow === 0) {
      if (col >= item.cols) {
        col = 0
        row += 1
      }
      if (col < 0) {
        col = item.cols - 1
        row -= 1
      }
    }
    if (row < 0 || row >= item.rows || col < 0 || col >= item.cols) return false
    moving.current = true
    board.setEditingCell({ row, col })
    return true
  }
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (document.activeElement !== el) el.focus()
    board.beginEdit()
    el.style.paddingTop = '0px'
    if (alignY === 'top') return
    const box = el.clientHeight
    const height = el.style.height
    el.style.height = '0px'
    const content = el.scrollHeight
    el.style.height = height
    const extra = Math.max(0, box - content)
    el.style.paddingTop = `${alignY === 'bottom' ? extra : extra / 2}px`
  })
  if ('text' in item) return <RichEditor key={item.id} item={item} style={editorStyle(item,camera,board.background)} />
  return (
    <textarea
      ref={ref}
      key={cell ? `${item.id}-${cell.row}-${cell.col}` : nodeId ? `${item.id}-${nodeId}` : item.id}
      className={`editor  ${item.type === 'mind' && nodeId === item.root.id ? 'mind-root' : ''} ${item.type === 'mind' && nodeId !== item.root.id ? 'mind-branch' : ''}`}
      style={item.type === 'table' ? tableEditorStyle(item, camera, cell ?? { row: 0, col: 0 }, board.background) : item.type === 'mind' ? mindEditorStyle(item, camera, nodeId ?? item.root.id) : editorStyle(item, camera, board.background)}
      defaultValue={item.type === 'table' && cell ? item.cells[cell.row * item.cols + cell.col] ?? '' : item.type === 'mind' && nodeId ? findMindNode(item.root, nodeId)?.text ?? '' : readEditable(item)}
      placeholder={item.type === 'mind' ? mindLabel('', nodeId === item.root.id ? 0 : 1) : undefined}
      rows={1}
      autoFocus
      spellCheck={false}
      onFocus={(event) => {
        board.beginEdit()
        if (board.freshEdit.current === item.id) event.currentTarget.select()
      }}
      onChange={(event) => {
        const value = event.target.value
        board.preview(
          board.itemsRef.current.map((current) => {
            if (current.id !== item.id) return current
            if (current.type === 'table' && cell) return writeTableCell(current, cell.row, cell.col, value)
            if (current.type === 'mind' && nodeId) return refitMind({ ...current, root: writeMindText(current.root, nodeId, value) }, mindAnchor(current))
            return writeEditable(current, value)
          }),
        )
      }}
      onBlur={() => {
        board.commitEdit()
        if (moving.current) {
          moving.current = false
          return
        }
        board.setEditingId(null)
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (!event.nativeEvent.isComposing && (item.type === 'table' || item.type === 'mind') && handleMarkShortcut(board, event)) {
          event.preventDefault()
          return
        }
        if (item.type === 'mind' && nodeId) {
          const current = mindNow()
          if (event.key === 'Tab' && current) {
            event.preventDefault()
            const written = refitMind({ ...current, root: writeMindText(current.root, nodeId, event.currentTarget.value) }, mindAnchor(current))
            if (event.shiftKey) {
              const parent = mindParentId(written.root, nodeId)
              if (!parent) {
                event.currentTarget.blur()
                return
              }
              moving.current = true
              board.freshEdit.current = null
              board.preview(board.itemsRef.current.map((entry) => (entry.id === item.id ? written : entry)))
              board.setEditingNode(parent)
              return
            }
            const added = addMindChild(written.root, nodeId)
            if (!added) {
              board.toast('这张导图已经够密了')
              return
            }
            openMind(refitMind({ ...written, root: added.root }, mindAnchor(written)), added.id)
            return
          }
          if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && current) {
            event.preventDefault()
            const written = refitMind({ ...current, root: writeMindText(current.root, nodeId, event.currentTarget.value) }, mindAnchor(current))
            const added = addMindSibling(written.root, nodeId)
            if (!added) {
              board.toast('这张导图已经够密了')
              return
            }
            openMind(refitMind({ ...written, root: added.root }, mindAnchor(written)), added.id)
            return
          }
          if ((event.key === 'Backspace' || event.key === 'Delete') && event.currentTarget.value === '' && nodeId !== item.root.id && current) {
            event.preventDefault()
            const parent = mindParentId(current.root, nodeId)
            const root = removeMindNode(current.root, nodeId)
            if (!root || !parent) return
            openMind(refitMind({ ...current, root }, mindAnchor(current)), parent)
            return
          }
        }
        if (item.type === 'table' && event.key === 'Tab') {
          event.preventDefault()
          if (!stepCell(0, event.shiftKey ? -1 : 1)) event.currentTarget.blur()
          return
        }
        if (item.type === 'table' && event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
          event.preventDefault()
          if (!stepCell(1, 0)) event.currentTarget.blur()
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          event.currentTarget.blur()
          board.undo()
        }
      }}
    />
  )
}

function mindEditorStyle(item: Extract<Item, { type: 'mind' }>, camera: Camera, nodeId: string): CSSProperties {
  const zoom = camera.zoom
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const box = laid.boxes.find((entry) => entry.id === nodeId) ?? laid.boxes[0]
  const screen = worldToScreen(item.x + box.x, item.y + box.y, camera)
  const center = worldToScreen(item.x + item.w / 2, item.y + item.h / 2, camera)
  const root = box.depth === 0
  return {
    left: screen.x,
    top: screen.y,
    width: box.w * zoom,
    height: box.h * zoom,
    fontSize: item.fontSize * zoom,
    fontFamily: fontStack(item.fontFamily),
    ...markStyle(findMindNode(item.root, nodeId)?.marks, root ? 650 : 500),
    lineHeight: 1.3,
    textAlign: 'center',
    color: root ? contrastInk(item.fill) : '#221E1A',
    background: root ? item.fill : '#FBF8F3',
    border: root ? '0' : `1.5px solid ${item.stroke}`,
    borderRadius: root ? 999 : 8,
    padding: `0 ${12 * zoom}px`,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
    transformOrigin: item.rotation ? `${center.x - screen.x}px ${center.y - screen.y}px` : undefined,
  }
}

function tableEditorStyle(item: Extract<Item, { type: 'table' }>, camera: Camera, cell: { row: number; col: number }, paper: string): CSSProperties {
  const zoom = camera.zoom
  const rule = 1.5
  const layout = tableLayout(item)
  const cw = layout.widths[cell.col]
  const ch = layout.heights[cell.row]
  const x = item.x + layout.x[cell.col]
  const y = item.y + layout.y[cell.row]
  const screen = worldToScreen(x, y, camera)
  const center = worldToScreen(item.x + item.w / 2, item.y + item.h / 2, camera)
  const fill = tableCellFill(item, cell.row * item.cols + cell.col)
  const ink = inkOn(fill || item.fill, paper)
  const wash = ink === '#221E1A' ? 'rgba(34, 30, 26, 0.07)' : 'rgba(251, 248, 243, 0.14)'
  return {
    left: screen.x,
    top: screen.y,
    width: Math.max(8, (cw - rule) * zoom),
    height: Math.max(8, (ch - rule) * zoom),
    fontSize: item.fontSize * zoom,
    fontFamily: fontStack(item.fontFamily),
    ...markStyle(item.cellMarks?.[cellIndex(item, cell)], cell.row === 0 ? 650 : 500),
    lineHeight: 1.35,
    color: fill ? contrastInk(fill) : ink,
    background: fill || (cell.row === 0 ? wash : 'transparent'),
    padding: `${4 * zoom}px ${8 * zoom}px`,
    textAlign: item.alignX,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
    transformOrigin: item.rotation ? `${center.x - screen.x}px ${center.y - screen.y}px` : undefined,
  }
}

function editorStyle(item: Item, camera: Camera, paper: string): CSSProperties {
  const zoom = camera.zoom
  if (item.type === 'frame') {
    const screen = worldToScreen(item.x, item.y - 26, camera)
    return {
      left: screen.x,
      top: screen.y,
      width: Math.max(80, item.w * zoom),
      height: 24 * zoom,
      fontSize: 13 * zoom,
      fontWeight: 650,
      color: item.color,
      background: paper,
      padding: `${2 * zoom}px ${4 * zoom}px`,
    }
  }
  if (item.type === 'text') {
    const display = item.fontSize >= 36
    const screen = worldToScreen(item.x, item.y, camera)
    return {
      left: screen.x,
      top: screen.y,
      width: item.w * zoom,
      height: item.h * zoom,
      fontSize: item.fontSize * zoom,
      fontFamily: fontStack(item.fontFamily),
      fontWeight: display ? 600 : 500,
      lineHeight: display ? 1.12 : 1.35,
      letterSpacing: display ? '-0.045em' : '0',
      color: item.color,
      background: 'transparent',
      padding: 0,
      textAlign: item.alignX,
      ...spin(item),
    }
  }
  const screen = worldToScreen(item.x, item.y, camera)
  const shape = item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond'
  const sticky = item.type === 'sticky'
  const [px,pt,pb]=shape ? padding(item) : [0,0,0]
  const padX = (sticky ? 18 : shape ? item.w * px : 2) * zoom
  const padTop = (sticky ? 16 : shape ? item.h * pt : 2) * zoom
  const padBottom = (sticky ? 18 : shape ? item.h * pb : 2) * zoom
  const fontSize = 'fontSize' in item ? item.fontSize : 15
  const color = shape && 'fill' in item ? inkOn(item.fill, paper) : '#221E1A'
  const align = 'alignX' in item ? item.alignX : 'left'
  return {
    left: screen.x + padX,
    top: screen.y + padTop,
    width: Math.max(24, item.w * zoom - padX * 2),
    height: Math.max(24, item.h * zoom - padTop - padBottom),
    fontSize: fontSize * zoom,
    fontFamily: 'fontFamily' in item ? fontStack(item.fontFamily) : undefined,
    fontWeight: 500,
    lineHeight: shape ? 1.4 : 1.45,
    color,
    background: 'transparent',
    padding: 0,
    textAlign: align,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    ...spin(item),
  }
}

function spin(item: Item): CSSProperties {
  if (!item.rotation) return {}
  return { transform: `rotate(${item.rotation}deg)`, transformOrigin: 'center' }
}
