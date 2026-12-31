import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SetStateAction } from 'react'
import { BoardCanvas } from './components/BoardCanvas'
import { HomePage } from './components/HomePage'
import { ArrowBar, HelpDialog, Menu, PenBar, SelectionBar, ShareDialog, Toolbar, TopBar, VideoPreview } from './components/Chrome'
import { Minimap } from './components/Minimap'
import { NotionPanel } from './components/NotionPanel'
import { BoardProvider } from './context'
import type { BoardApi } from './context'
import { clamp, defaultTextColor, fitCamera, screenToWorld } from './geometry'
import {
  alignObjects,
  applyStyle,
  cloneItems,
  copyTableCells,
  distributeObjects,
  expandGroupIds,
  expandMoveIds,
  boardText,
  fitTextItem,
  groupItems,
  isLocked,
  loadBoard,
  nextZ,
  parseBoard,
  pasteShift,
  sameItems,
  sameBoard,
  serializeBoard,
  type BoardFile,
  saveBoard,
  saveView,
  seedItems,
  toggleLocked,
  translateItem,
  uid,
  ungroupItems,
} from './model'
import { NotionError, pageExcerpt, readStored, refreshNotionPage, TOKEN_KEY } from './notion'
import type { NotionPage } from './notion'
import { boardNameFromPath, explainFileError, fileLabel, namesMatchPath, pickLocalFile } from './files'
import { forgetEntry, libraryPathId, listLibrary, readStoredBoard, rememberBoard, sessionForFile, toggleFavorite, watchLibrary, type LibraryEntry } from './library'
import { captureLibraryThumb } from './thumb'
import { adoptSession, boardSessionId, isFreshBoard, startsOnHome } from './session'
import { publishShare, readShare, sharedBoardId, sharedBoardMode, type ShareLinks } from './share'
import { filesFromClipboard, mediaItemFromFile, type PlacedMedia } from './images'
import { cellIndex, clearCellMedia, fillCells, selectedCell } from './cellMedia'
import { cellRange, clearCells } from './cellSelection'
import type { CellTarget } from './types'
import { exportViewport, selectionImage } from './paint'
import type { Camera, DistributeAxis, Item, ObjectAlign, Point, Prefs, StylePatch, TableCell, Tool } from './types'
import { handleMarkShortcut } from './components/TextMarks'
import { DEFAULT_BACKGROUND, DEFAULT_PREFS } from './types'

function listLibraryAfterRemember(name: string, path: string | null, items: Item[], background: string, text?: string, sessionId: string | null = null, dots = true) {
  const entry = rememberBoard({ name, path, sessionId, background, items, text })
  void captureLibraryThumb(entry.id, items, background, dots)
  return listLibrary()
}

function rememberHistory(past: Item[][], before: Item[], after: Item[]) {
  if (sameItems(before, after)) return false
  past.push(before)
  if (past.length > 100) past.shift()
  return true
}

export function App() {
  const [library, setLibrary] = useState<LibraryEntry[]>(listLibrary)
  const [boot] = useState(() => {
    const sessionId = boardSessionId()
    const fresh = isFreshBoard()
    const saved = loadBoard(sessionId, !fresh)
    if (saved) return { sessionId, ...saved }
    if (fresh || library.length) {
      return {
        sessionId,
        name: '未命名',
        items: [] as Item[],
        camera: { panX: 72, panY: 48, zoom: 1 },
        background: DEFAULT_BACKGROUND,
        dots: true,
      }
    }
    const items = seedItems()
    return {
      sessionId,
      name: '未命名',
      items,
      camera: fitCamera(items, window.innerWidth, window.innerHeight),
      background: DEFAULT_BACKGROUND,
      dots: true,
    }
  })
  const [name, setName] = useState(boot.name)
  const [items, setItems] = useState<Item[]>(boot.items)
  const [camera, setCameraState] = useState<Camera>(boot.camera)
  const [background, setBackgroundState] = useState(boot.background)
  const [dots, setDotsState] = useState(boot.dots)
  const [selection, setSelectionState] = useState<string[]>([])
  const [tool, setToolState] = useState<Tool>(() => (sharedBoardMode() === 'preview' ? 'hand' : 'select'))
  const [editingId, setEditingState] = useState<string | null>(null)
  const [selectedCells, setSelectedCells] = useState<TableCell[]>([])
  const editingCell = selectedCells[0] ?? null
  const [editingNode, setEditingNodeState] = useState<string | null>(null)
  const [space, setSpace] = useState(false)
  const [epoch, setEpoch] = useState(0)
  const [notionOpen, setNotionOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [shareLinks, setShareLinks] = useState<ShareLinks | null>(null)
  const [viewOnly, setViewOnlyState] = useState(() => sharedBoardMode() === 'preview')
  const previewLocked = sharedBoardMode() === 'preview'
  const viewOnlyRef = useRef(viewOnly)
  viewOnlyRef.current = viewOnly
  const [homeOpen, setHomeOpen] = useState(() => startsOnHome())
  const homeOpenRef = useRef(homeOpen)
  homeOpenRef.current = homeOpen
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...DEFAULT_PREFS, textColor: defaultTextColor(boot.background) }))
  const [filePath, setFilePath] = useState<string | null>(null)
  const [savedBoard, setSavedBoard] = useState<BoardFile>(boot)

  const itemsRef = useRef(items)
  const selectionRef = useRef(selection)
  const cameraRef = useRef(camera)
  const backgroundRef = useRef(background)
  const dotsRef = useRef(dots)
  const toolRef = useRef(tool)
  const editingRef = useRef(editingId)
  const prefsRef = useRef(prefs)
  const freshEdit = useRef<string | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const lastWorldRef = useRef<Point | null>(null)
  const nameRef = useRef(name)
  const past = useRef<Item[][]>([])
  const future = useRef<Item[][]>([])
  const gestureBase = useRef<Item[] | null>(null)
  const editBase = useRef<Item[] | null>(null)
  const clipboard = useRef<Item[]>([])
  const toastTimer = useRef(0)
  const filePathRef = useRef<string | null>(null)
  const sessionIdRef = useRef(boot.sessionId)
  const opening = useRef(false)
  const closing = useRef<Promise<boolean> | null>(null)
  const savedBoardRef = useRef(savedBoard)
  const lastCache = useRef<{ session: string; name: string; items: Item[]; background: string; dots: boolean; stored: boolean } | null>(null)
  const dirtyRef = useRef(false)
  const live = useRef<BoardApi>(null!)

  itemsRef.current = items
  cameraRef.current = camera
  backgroundRef.current = background
  dotsRef.current = dots
  toolRef.current = tool
  editingRef.current = editingId
  prefsRef.current = prefs
  nameRef.current = name
  selectionRef.current = selection
  filePathRef.current = filePath
  const snapshot = useCallback((title: string): BoardFile => ({
    name: title, items: itemsRef.current, camera: cameraRef.current, background: backgroundRef.current, dots: dotsRef.current,
  }), [])
  const markSaved = useCallback((board: BoardFile) => {
    savedBoardRef.current = board
    setSavedBoard(board)
  }, [])
  const dirty = useMemo(() => !sameBoard({ name, items, camera, background, dots }, savedBoard),
    [name, items, camera, background, dots, savedBoard])
  dirtyRef.current = dirty

  const bump = () => setEpoch((value) => value + 1)

  const setCamera = useCallback((next: Camera) => {
    cameraRef.current = next
    setCameraState(next)
  }, [])

  const setDots = useCallback((next: boolean) => {
    if (viewOnlyRef.current) return
    dotsRef.current = next
    setDotsState(next)
  }, [])

  const setBackground = useCallback((next: string) => {
    if (viewOnlyRef.current) return
    backgroundRef.current = next
    setBackgroundState(next)
    const current = prefsRef.current.textColor.toUpperCase()
    if (current === '#221E1A' || current === '#FFFFFF' || current === '#FBF8F3') {
      const textColor = defaultTextColor(next)
      const prefsNext = { ...prefsRef.current, textColor }
      prefsRef.current = prefsNext
      setPrefs(prefsNext)
    }
  }, [])

  const setSelection = useCallback((value: SetStateAction<string[]>) => {
    const next = typeof value === 'function' ? value(selectionRef.current) : value
    if (next.length !== 1 || next[0] !== selectionRef.current[0]) setSelectedCells([])
    else {
      const table = itemsRef.current.find(item => item.id === next[0])
      if (table?.type === 'table') setSelectedCells(cells => cells.filter(cell => cellIndex(table, cell) >= 0))
    }
    selectionRef.current = next
    setSelectionState(next)
  }, [])

  const setTool = useCallback((next: Tool) => {
    const tool = viewOnlyRef.current && next !== 'hand' && next !== 'select' ? 'hand' : next
    toolRef.current = tool
    setToolState(tool)
  }, [])

  const setEditingCell = useCallback((cell: TableCell | null) => {
    setSelectedCells(cell ? [cell] : [])
  }, [])

  const setEditingNode = useCallback((id: string | null) => {
    setEditingNodeState(id)
  }, [])

  const setEditingId = useCallback((id: string | null) => {
    if (viewOnlyRef.current && id) return
    editingRef.current = id
    setEditingState(id)
    if (!id) setEditingNode(null)
  }, [setEditingCell, setEditingNode])

  const setPreview = useCallback((id: string | null) => {
    setPreviewId(id)
  }, [])

  const toast = useCallback((text: string) => {
    setMessage(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setMessage(null), 2800)
  }, [])

  const preview = useCallback((next: Item[]) => {
    if (viewOnlyRef.current) return
    itemsRef.current = next
    setItems(next)
  }, [])

  const silent = preview

  const beginGesture = useCallback(() => {
    // All board edits replace changed items. Keep previous versions by reference,
    // so a pointer press does not copy every image and video into history.
    if (!gestureBase.current) gestureBase.current = itemsRef.current
  }, [])

  const commitGesture = useCallback(() => {
    const base = gestureBase.current
    if (!base) return
    gestureBase.current = null
    if (rememberHistory(past.current, base, itemsRef.current)) {
      future.current = []
      bump()
    }
  }, [])

  const beginEdit = useCallback(() => {
    if (viewOnlyRef.current) return
    if (!editBase.current) editBase.current = itemsRef.current
  }, [])

  const commitEdit = useCallback(() => {
    const base = editBase.current
    if (!base) return
    editBase.current = null
    if (rememberHistory(past.current, base, itemsRef.current)) {
      future.current = []
      bump()
    }
  }, [])

  const commit = useCallback((next: Item[]) => {
    if (viewOnlyRef.current) return
    let changed = false
    if (editBase.current) {
      const base = editBase.current
      editBase.current = null
      changed = rememberHistory(past.current, base, itemsRef.current) || changed
    }
    if (gestureBase.current) {
      const base = gestureBase.current
      gestureBase.current = null
      changed = rememberHistory(past.current, base, itemsRef.current) || changed
    }
    const prev = itemsRef.current
    itemsRef.current = next
    setItems(next)
    changed = rememberHistory(past.current, prev, next) || changed
    if (changed) {
      future.current = []
      bump()
    }
  }, [])

  const undo = useCallback(() => {
    if (viewOnlyRef.current) return
    if (gestureBase.current) commitGesture()
    if (editBase.current) commitEdit()
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(itemsRef.current)
    itemsRef.current = prev
    setItems(prev)
    setSelection((ids) => ids.filter((id) => prev.some((item) => item.id === id)))
    bump()
  }, [commitEdit, commitGesture, setSelection])

  const redo = useCallback(() => {
    if (viewOnlyRef.current) return
    const next = future.current.pop()
    if (!next) return
    past.current.push(itemsRef.current)
    itemsRef.current = next
    setItems(next)
    setSelection((ids) => ids.filter((id) => next.some((item) => item.id === id)))
    bump()
  }, [setSelection])

  const deleteIds = useCallback(
    (ids: string[]) => {
      if (viewOnlyRef.current) return
      const expanded = expandGroupIds(itemsRef.current, ids)
      const set = new Set([...expanded].filter((id) => !isLocked(itemsRef.current.find((item) => item.id === id))))
      if (!set.size) {
        if (ids.some((id) => isLocked(itemsRef.current.find((item) => item.id === id)))) toast('先解锁，再删除')
        return
      }
      if (editingRef.current && set.has(editingRef.current)) {
        commitEdit()
        setEditingId(null)
      }
      commit(itemsRef.current.filter((item) => !set.has(item.id)))
      setSelection((current) => current.filter((id) => !set.has(id)))
    },
    [commit, commitEdit, setEditingId, setSelection, toast],
  )

  const duplicateIds = useCallback(
    (ids: string[]) => {
      const members = expandGroupIds(itemsRef.current, ids)
      const picked = itemsRef.current.filter((item) => members.has(item.id))
      if (!picked.length) return
      const copies = cloneItems(picked, 28, 28, nextZ(itemsRef.current), itemsRef.current)
      commit([...itemsRef.current, ...copies])
      setSelection(copies.map((item) => item.id))
    },
    [commit, setSelection],
  )

  function copySource() {
    const cells = live.current.selectedCells
    if (cells.length < 2) return itemsRef.current
    const table = itemsRef.current.find(item => item.id === selectionRef.current[0])
    return table?.type === 'table' ? [copyTableCells(table, cells)] : itemsRef.current
  }

  const copyImage = useCallback(async () => {
    const ids = [...expandGroupIds(itemsRef.current, selectionRef.current)]
    if (!ids.length) return toast('请先选择要复制的对象')
    try {
      const image = selectionImage(copySource(), ids, backgroundRef.current)
      try {
        await navigator.clipboard.write([new ClipboardItem({'image/png': image})])
        toast('已复制选区图片')
      } catch {
        const url = URL.createObjectURL(await image)
        const link = document.createElement('a')
        link.href = url
        link.download = '纸间选区.png'
        link.click()
        window.setTimeout(()=>URL.revokeObjectURL(url),30000)
        toast('无法写入剪贴板，已改为下载 PNG')
      }
    } catch { toast('选区图片生成失败，请缩小选区重试') }
  },[toast])

  const copySelection = useCallback(() => {
    const members = expandGroupIds(itemsRef.current, selectionRef.current)
    const picked = copySource().filter((item) => members.has(item.id))
    if (!picked.length) return
    clipboard.current = picked
    void navigator.clipboard.writeText(' ').catch(() => {})
    toast('已复制')
  }, [toast])

  const putCellMedia = useCallback((target: CellTarget, media: PlacedMedia[]) => {
    if (viewOnlyRef.current || homeOpenRef.current) return
    const table = itemsRef.current.find(item => item.id === target.tableId)
    if (table?.type !== 'table' || cellIndex(table, target) < 0) return toast('找不到目标单元格')
    if (table.locked) return toast('请先解锁表格')
    const result = fillCells(table, target, media)
    if (!result.count) return toast('没有可用的空格，请增加行或列')
    const next = itemsRef.current.map(item => item === table ? result.table : item)
    if (boardText(nameRef.current, next, cameraRef.current, backgroundRef.current, dotsRef.current).length > 40_000_000) {
      return toast('插入后将超过白板文件大小限制，请缩小文件或分批放到不同白板')
    }
    setEditingId(null)
    commit(next)
    setSelection([table.id])
    setEditingCell({ row: target.row, col: target.col })
    setTool('select')
    if (result.count < media.length) toast(`空格不足，已放入前 ${result.count} 个文件`)
  }, [commit, setEditingCell, setEditingId, setSelection, setTool, toast])

  const paste = useCallback((at?: Point | null) => {
    if (viewOnlyRef.current) return
    if (!clipboard.current.length) {
      toast('还没有复制内容')
      return
    }
    const cell = selectedCell(itemsRef.current, selectionRef.current, live.current.editingCell)
    if (cell && clipboard.current.every((item): item is PlacedMedia => item.type === 'image' || item.type === 'video')) {
      return putCellMedia(cell, clipboard.current)
    }
    const target = at === undefined ? lastWorldRef.current : at
    const shift = pasteShift(clipboard.current, target)
    const copies = cloneItems(clipboard.current, shift.dx, shift.dy, nextZ(itemsRef.current), itemsRef.current)
    commit([...itemsRef.current, ...copies])
    setSelection(copies.map((item) => item.id))
  }, [commit, putCellMedia, setSelection, toast])

  const placeImages = useCallback(
    async (files: File[], at?: Point, target?: CellTarget) => {
      if (viewOnlyRef.current) return
      const session = sessionIdRef.current
      if (target && itemsRef.current.find(item => item.id === target.tableId)?.locked) return toast('请先解锁表格')
      const el = viewportRef.current
      const origin = at ?? lastWorldRef.current ?? screenToWorld((el?.clientWidth ?? 800) / 2, (el?.clientHeight ?? 600) / 2, cameraRef.current)
      const made: PlacedMedia[] = []
      let z = nextZ(itemsRef.current)
      let tooBig = false
      let videoFailed = false
      for (const [index, file] of files.entries()) {
        const placed = await mediaItemFromFile(file, { x: origin.x + index * 28, y: origin.y + index * 28 }, uid(), z)
        if ('error' in placed) {
          if (placed.error === 'big') tooBig = true
          else if (placed.error === 'video') videoFailed = true
          continue
        }
        z += 1
        made.push(placed.item)
      }
      if (session !== sessionIdRef.current || homeOpenRef.current || viewOnlyRef.current) return
      if (!made.length || (target && made.length !== files.length)) {
        toast(tooBig ? '这段视频太大，没有贴上' : videoFailed ? '这段视频没有贴上' : '这张图片没有贴上')
        return
      }
      if (target) return putCellMedia(target, made)
      if (editingRef.current) {
        commitEdit()
        setEditingId(null)
      }
      commit([...itemsRef.current, ...made])
      setSelection(made.map((item) => item.id))
      setTool('select')
      const video = made.find((item) => item.type === 'video')
      if (video) setPreview(video.id)
    },
    [commit, commitEdit, putCellMedia, setEditingId, setPreview, setSelection, setTool, toast],
  )

  const reorder = useCallback(
    (ids: string[], dir: 'front' | 'back') => {
      const set = new Set(ids.filter((id) => !itemsRef.current.find((item) => item.id === id)?.locked))
      if (!set.size) return
      if (dir === 'front') {
        let z = nextZ(itemsRef.current)
        commit(itemsRef.current.map((item) => (set.has(item.id) ? { ...item, z: z++ } : item)))
      } else {
        let z = Math.min(...itemsRef.current.map((item) => item.z)) - set.size
        commit(itemsRef.current.map((item) => (set.has(item.id) ? { ...item, z: z++ } : item)))
      }
    },
    [commit],
  )

  const styleSelection = useCallback(
    (patch: StylePatch) => {
      commit(itemsRef.current.map((item) => (selectionRef.current.includes(item.id) && !item.locked ? applyStyle(item, patch) : item)))
      const selected = itemsRef.current.filter((item) => selectionRef.current.includes(item.id))
      const sizingText = selected.some((item) => item.type === 'text')
      const sizingBox = selected.some((item) => item.type === 'sticky' || item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond' || item.type === 'table' || item.type === 'mind')
      const nextPrefs = {
        ...prefsRef.current,
        sticky: patch.sticky ?? prefsRef.current.sticky,
        fill: patch.fill ?? prefsRef.current.fill,
        textColor: patch.textColor ?? prefsRef.current.textColor,
        stroke: patch.stroke ?? prefsRef.current.stroke,
        fontSize: sizingText && patch.fontSize !== undefined ? patch.fontSize : prefsRef.current.fontSize,
        boxFontSize: sizingBox && patch.fontSize !== undefined ? patch.fontSize : prefsRef.current.boxFontSize,
        fontFamily: patch.fontFamily ?? prefsRef.current.fontFamily,
        penWidth: selected.some((item) => item.type === 'path') && patch.strokeWidth !== undefined ? patch.strokeWidth : prefsRef.current.penWidth,
        penStyle: selected.some((item) => item.type === 'path') && patch.penStyle ? patch.penStyle : prefsRef.current.penStyle,
        arrowWidth: selected.some((item) => item.type === 'arrow') && patch.strokeWidth !== undefined ? patch.strokeWidth : prefsRef.current.arrowWidth,
        alignX: patch.alignX ?? prefsRef.current.alignX,
        alignY: patch.alignY ?? prefsRef.current.alignY,
      }
      prefsRef.current = nextPrefs
      setPrefs(nextPrefs)
    },
    [commit],
  )

  const patchPrefs = useCallback((patch: Partial<Prefs>) => {
    const next = { ...prefsRef.current, ...patch }
    prefsRef.current = next
    setPrefs(next)
  }, [])

  const nudge = useCallback(
    (dx: number, dy: number) => {
      const ids = selectionRef.current
      if (!ids.length) return
      const moveIds = expandMoveIds(itemsRef.current, ids)
      if (!moveIds.size) {
        toast('锁定的对象要先解锁才能移动')
        return
      }
      const detach = new Set(ids.filter((id) => itemsRef.current.find((item) => item.id === id)?.type === 'arrow'))
      commit(itemsRef.current.map((item) => (moveIds.has(item.id) ? translateItem(item, dx, dy, detach.has(item.id), itemsRef.current) : item)))
    },
    [commit, toast],
  )

  const alignSelection = useCallback(
    (kind: ObjectAlign) => {
      const ids = [...expandGroupIds(itemsRef.current, selectionRef.current)]
      commit(alignObjects(itemsRef.current, ids, kind))
    },
    [commit],
  )

  const distributeSelection = useCallback(
    (axis: DistributeAxis) => {
      const ids = [...expandGroupIds(itemsRef.current, selectionRef.current)]
      commit(distributeObjects(itemsRef.current, ids, axis))
    },
    [commit],
  )

  const toggleLock = useCallback(() => {
    const ids = [...expandGroupIds(itemsRef.current, selectionRef.current)]
    if (!ids.length) return
    commit(toggleLocked(itemsRef.current, ids))
  }, [commit])

  const groupSelection = useCallback(() => {
    const ids = selectionRef.current
    if (expandGroupIds(itemsRef.current, ids).size < 2) return
    commit(groupItems(itemsRef.current, ids))
    toast('已组合')
  }, [commit, toast])

  const ungroupSelection = useCallback(() => {
    commit(ungroupItems(itemsRef.current, selectionRef.current))
    toast('已取消组合')
  }, [commit, toast])

  const zoomAt = useCallback(
    (nextZoom: number, anchor?: Point) => {
      const cam = cameraRef.current
      const el = viewportRef.current
      const sx = anchor?.x ?? (el?.clientWidth ?? window.innerWidth) / 2
      const sy = anchor?.y ?? (el?.clientHeight ?? window.innerHeight) / 2
      const zoom = clamp(nextZoom, 0.15, 2.6)
      const world = screenToWorld(sx, sy, cam)
      setCamera({ zoom, panX: sx - world.x * zoom, panY: sy - world.y * zoom })
    },
    [setCamera],
  )

  const zoomBy = useCallback((factor: number) => zoomAt(cameraRef.current.zoom * factor), [zoomAt])
  const resetZoom = useCallback(() => zoomAt(1), [zoomAt])
  const fit = useCallback(() => {
    const el = viewportRef.current
    setCamera(fitCamera(itemsRef.current, el?.clientWidth ?? window.innerWidth, el?.clientHeight ?? window.innerHeight))
  }, [setCamera])

  const fitSelection = useCallback(() => {
    const picked = itemsRef.current.filter((item) => selectionRef.current.includes(item.id))
    const el = viewportRef.current
    const width = el?.clientWidth ?? window.innerWidth
    const height = el?.clientHeight ?? window.innerHeight
    setCamera(fitCamera(picked.length ? picked : itemsRef.current, width, height))
  }, [setCamera])

  const exportPng = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    void exportViewport(itemsRef.current, cameraRef.current, el.clientWidth, el.clientHeight, nameRef.current, backgroundRef.current, dotsRef.current).then(() => toast('已导出当前画面'))
  }, [toast])

  const applyBoard = useCallback(
    (board: { name: string; items: Item[]; camera: Camera; background: string; dots: boolean }, path: string | null) => {
      if (path) {
        const session = sessionForFile(path)
        sessionIdRef.current = session
        adoptSession(session)
      }
      past.current = []
      future.current = []
      gestureBase.current = null
      editBase.current = null
      itemsRef.current = board.items
      filePathRef.current = path
      setItems(board.items)
      const displayName = path ? boardNameFromPath(path) : board.name
      setName(displayName)
      nameRef.current = displayName
      setCamera(board.camera)
      backgroundRef.current = board.background
      setBackgroundState(board.background)
      dotsRef.current = board.dots
      setDotsState(board.dots)
      const current = prefsRef.current.textColor.toUpperCase()
      if (current === '#221E1A' || current === '#FFFFFF' || current === '#FBF8F3') {
        const prefsNext = { ...prefsRef.current, textColor: defaultTextColor(board.background) }
        prefsRef.current = prefsNext
        setPrefs(prefsNext)
      }
      setSelection([])
      setEditingId(null)
      setEditingCell(null)
      setFilePath(path)
      markSaved({ ...board, name: displayName })
      dirtyRef.current = false
      bump()
    },
    [markSaved, setCamera, setEditingCell, setEditingId, setSelection],
  )

  const saveFile = useCallback(
    async (saveAs = false) => {
      const bridge = window.zhijian
      try {
        if (bridge) {
          let target = saveAs ? null : filePathRef.current
          const pickedPath = !target
          if (!target) {
            target = await bridge.pickSave(nameRef.current || '未命名')
            if (!target) return
          }
          const syncTitle = pickedPath || saveAs
          const title = syncTitle ? boardNameFromPath(target) : nameRef.current.trim() || '未命名'
          const saved = snapshot(title)
          const text = serializeBoard(saved)
          await bridge.write(target, text)
          if (syncTitle) {
            if (filePathRef.current && libraryPathId(filePathRef.current) !== libraryPathId(target)) {
              sessionIdRef.current = sessionForFile(target)
              adoptSession(sessionIdRef.current)
            }
            nameRef.current = title
            setName(title)
          }
          filePathRef.current = target
          setFilePath(target)
          markSaved(saved)
          saveBoard(sessionIdRef.current, title, itemsRef.current, cameraRef.current, backgroundRef.current, dotsRef.current)
          setLibrary(listLibraryAfterRemember(title, target, itemsRef.current, backgroundRef.current, text, sessionIdRef.current, dotsRef.current))
          toast(`已保存 ${fileLabel(target)}`)
          return
        }
        const download = `${(nameRef.current || '未命名').replace(/[\\/:*?"<>|]/g, ' ').trim() || '未命名'}.zhijian.json`
        const title = boardNameFromPath(download)
        nameRef.current = title
        setName(title)
        const saved = snapshot(title)
        const text = serializeBoard(saved)
        const blob = new Blob([text], { type: 'application/json' })
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = download
        link.click()
        URL.revokeObjectURL(link.href)
        markSaved(saved)
        setLibrary(listLibraryAfterRemember(title, null, itemsRef.current, backgroundRef.current, text, sessionIdRef.current, dotsRef.current))
        toast('已下载到本地')
      } catch (error) {
        toast(explainFileError(error))
      }
    },
    [markSaved, snapshot, toast],
  )

  const boardHeldBehindHome = () => itemsRef.current.length > 0 || !!filePathRef.current || dirtyRef.current

  const openBoardInNewWindow = useCallback(async (text: string, path: string | null) => {
    const bridge = window.zhijian
    if (path && bridge?.openBoard) {
      await bridge.openBoard(path)
      return
    }
    if (bridge?.openBoardText) {
      await bridge.openBoardText(text)
      return
    }
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    localStorage.setItem(`zhijian.handoff.${id}`, text)
    window.open(`${window.location.pathname}?session=${id}&fresh=1`, '_blank', 'noopener')
  }, [])

  const openBoardPayload = useCallback(async (text: string, path: string | null) => {
    const board = parseBoard(text)
    if (!board) {
      toast('这个文件不是纸间的白板')
      return
    }
    const openHere = homeOpenRef.current && !boardHeldBehindHome()
    if (!openHere) {
      await openBoardInNewWindow(text, path)
      toast(path ? `已在新窗口打开 ${fileLabel(path)}` : '已在新窗口打开这张白板')
      return
    }
    applyBoard(board, path)
    setHomeOpen(false)
    setLibrary(listLibraryAfterRemember(path ? boardNameFromPath(path) : board.name, path, board.items, board.background, text, sessionIdRef.current, board.dots))
    toast(path ? `已打开 ${fileLabel(path)}` : '已打开这张白板')
  }, [applyBoard, openBoardInNewWindow, toast])

  const openFile = useCallback(async () => {
    const bridge = window.zhijian
    try {
      let text = ''
      let path: string | null = null
      if (bridge) {
        const picked = await bridge.pickOpen()
        if (!picked) return
        text = picked.text
        path = picked.path
      } else {
        const file = await pickLocalFile()
        if (!file) return
        text = await file.text()
      }
      await openBoardPayload(text, path)
    } catch (error) {
      toast(explainFileError(error))
    }
  }, [openBoardPayload, toast])

  const openDroppedFile = useCallback(async (file: File) => {
    try {
      const bridge = window.zhijian
      const droppedPath = bridge?.pathForFile?.(file) || ''
      if (droppedPath && bridge?.readPath) {
        const picked = await bridge.readPath(droppedPath)
        await openBoardPayload(picked.text, picked.path)
        return
      }
      await openBoardPayload(await file.text(), null)
    } catch (error) {
      toast(explainFileError(error))
    }
  }, [openBoardPayload, toast])

  const recoverCopy = useCallback(() => {
    sessionIdRef.current = crypto.randomUUID().slice(0, 16)
    adoptSession(sessionIdRef.current)
    setHomeOpen(false)
    toast('无法确认缓存对应的原文件，已恢复为独立副本，请另存为')
  }, [toast])

  const openLibraryEntry = useCallback(
    async (entry: LibraryEntry, resume = false) => {
      if (opening.current) return
      opening.current = true
      try {
        let text = ''
        let path: string | null = entry.path
        if (entry.path) {
          if (!window.zhijian?.readPath) throw new Error('请通过「打开文件」重新选择这张白板')
          const picked = await window.zhijian.readPath(entry.path)
          text = picked.text
          path = picked.path
        } else if (entry.sessionId) {
          const loaded = loadBoard(entry.sessionId, false)
          if (!loaded) {
            toast('这张白板已经不在了')
            return
          }
          if (!homeOpenRef.current) {
            const packed = boardText(loaded.name, loaded.items, loaded.camera, loaded.background, loaded.dots)
            await openBoardInNewWindow(packed, null)
            toast('已在新窗口打开这张白板')
            return
          }
          adoptSession(entry.sessionId)
          sessionIdRef.current = entry.sessionId
          applyBoard(loaded, null)
          setHomeOpen(false)
          setLibrary(listLibraryAfterRemember(loaded.name, null, loaded.items, loaded.background, undefined, entry.sessionId, loaded.dots))
          return
        } else if (entry.stored) {
          text = readStoredBoard(entry.id) ?? ''
          path = null
        }
        const board = parseBoard(text)
        if (!board) {
          if (resume) return recoverCopy()
          toast('没有打开这张白板')
          return
        }
        if (resume && path && (!sameItems(board.items, itemsRef.current) ||
          board.background !== backgroundRef.current || board.dots !== dotsRef.current)) {
          // A recovered draft can contain changes that never reached disk.
          return recoverCopy()
        }
        if (!homeOpenRef.current) {
          await openBoardInNewWindow(text, path)
          toast(path ? `已在新窗口打开 ${fileLabel(path)}` : '已在新窗口打开这张白板')
          return
        }
        if (!path) {
          sessionIdRef.current = crypto.randomUUID().slice(0, 16)
          adoptSession(sessionIdRef.current)
        }
        applyBoard(board, path)
        setHomeOpen(false)
        setLibrary(listLibraryAfterRemember(path ? boardNameFromPath(path) : board.name, path, board.items, board.background, text, sessionIdRef.current, board.dots))
      } catch (error) {
        if (resume) return recoverCopy()
        toast(explainFileError(error))
      } finally {
        opening.current = false
      }
    },
    [applyBoard, openBoardInNewWindow, recoverCopy, toast],
  )

  function continueEditing() {
    if (!filePathRef.current) {
      const linked = library.filter(entry => entry.path && entry.sessionId === sessionIdRef.current)
      if (linked.length === 1 && linked[0].path && namesMatchPath(name, linked[0].path)) {
        void openLibraryEntry(linked[0], true)
        return
      }
      if (linked.length) return recoverCopy()
    }
    setHomeOpen(false)
  }

  const shareText = useCallback(
    async (text: string) => {
      try {
        const links = await publishShare(text)
        setShareLinks(links)
        try {
          await navigator.clipboard.writeText(links.preview)
          toast('仅预览链接已复制')
        } catch {
          toast('本地链接已生成')
        }
      } catch (error) {
        toast(explainFileError(error))
      }
    },
    [toast],
  )

  const shareBoard = useCallback(async () => {
    await shareText(boardText(nameRef.current, itemsRef.current, cameraRef.current, backgroundRef.current, dotsRef.current))
  }, [shareText])

  const shareLibraryEntry = useCallback(
    async (entry: LibraryEntry) => {
      try {
        let text = ''
        if (entry.path && window.zhijian?.readPath) {
          text = (await window.zhijian.readPath(entry.path)).text
        } else if (entry.sessionId) {
          const board = loadBoard(entry.sessionId, false)
          if (!board) {
            toast('这张白板已经不在了')
            return
          }
          text = boardText(board.name, board.items, board.camera, board.background, board.dots)
        } else if (entry.stored) {
          text = readStoredBoard(entry.id) ?? ''
        }
        if (!parseBoard(text)) {
          toast('没有分享这张白板')
          return
        }
        await shareText(text)
      } catch (error) {
        toast(explainFileError(error))
      }
    },
    [shareText, toast],
  )

  const openNewWindow = useCallback(async () => {
    const bridge = window.zhijian
    if (bridge?.newWindow) {
      await bridge.newWindow()
      return
    }
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    window.open(`${window.location.pathname}?session=${id}&fresh=1`, '_blank', 'noopener')
  }, [])

  const newBoard = useCallback(() => {
    void openNewWindow()
  }, [openNewWindow])

  const flushFile = useCallback(async () => {
    if (homeOpenRef.current) return true
    const bridge = window.zhijian
    const current = filePathRef.current
    if (!bridge?.write || !bridge.rename || !current) return true
    const title = nameRef.current.trim() || '未命名'
    try {
      const saved = snapshot(title)
      const changed = !sameBoard(saved, savedBoardRef.current)
      if (!changed && namesMatchPath(title, current)) return true
      const text = serializeBoard(saved)
      if (changed) {
        await bridge.write(current, text)
        markSaved(saved)
      }
      if (boardNameFromPath(current) === title) {
        setLibrary(listLibraryAfterRemember(title, current, itemsRef.current, backgroundRef.current, text, sessionIdRef.current, dotsRef.current))
        return true
      }
      const next = await bridge.rename(current, title)
      filePathRef.current = next
      setFilePath(next)
      forgetEntry(libraryPathId(current))
      const finalName = boardNameFromPath(next)
      const final = snapshot(finalName)
      const packed = finalName === title && sameBoard(saved, final) ? text : serializeBoard(final)
      if (packed !== text) await bridge.write(next, packed)
      nameRef.current = finalName
      setName(finalName)
      markSaved(final)
      setLibrary(listLibraryAfterRemember(finalName, next, itemsRef.current, backgroundRef.current, packed, sessionIdRef.current, dotsRef.current))
      return true
    } catch (error) {
      toast(explainFileError(error))
      return false
    }
  }, [markSaved, snapshot, toast])

  // Blurring the title and clicking Home can request the same rename at once.
  const closeBoard = useCallback(() => {
    if (!closing.current) {
      closing.current = flushFile().finally(() => { closing.current = null })
    }
    return closing.current
  }, [flushFile])

  useEffect(() => {
    const shareId = sharedBoardId()
    if (!shareId) return
    let cancel = false
    void readShare(shareId)
      .then((text) => {
        if (cancel) return
        const board = parseBoard(text)
        if (!board) {
          toast('这个本地链接不是纸间的白板')
          setHomeOpen(true)
          return
        }
        applyBoard(board, null)
        setHomeOpen(false)
        setLibrary(listLibraryAfterRemember(board.name, null, board.items, board.background, text, sessionIdRef.current, board.dots))
        toast(`已打开 ${board.name}`)
      })
      .catch((error) => {
        if (cancel) return
        toast(explainFileError(error))
        setHomeOpen(true)
      })
    return () => {
      cancel = true
    }
  }, [applyBoard, toast])

  useEffect(() => {
    const session = new URLSearchParams(window.location.search).get('session')
    if (session) {
      const key = `zhijian.handoff.${session}`
      const handoff = localStorage.getItem(key)
      if (handoff) {
        localStorage.removeItem(key)
        const board = parseBoard(handoff)
        if (board) {
          applyBoard(board, null)
          setHomeOpen(false)
        }
      }
    }
    const bridge = window.zhijian
    if (!bridge?.takeBoot) return
    void bridge.takeBoot().then((boot) => {
      if (!boot) return
      const board = parseBoard(boot.text)
      if (!board) {
        toast('这个文件不是纸间的白板')
        return
      }
      applyBoard(board, boot.path)
      setHomeOpen(false)
      setLibrary(listLibraryAfterRemember(boot.path ? boardNameFromPath(boot.path) : board.name, boot.path, board.items, board.background, boot.text, sessionIdRef.current, board.dots))
    })
  }, [applyBoard, toast])

  const clearBoard = useCallback(() => {
    commit([])
    setSelection([])
    setEditingCell(null)
    toast('画板已清空，可以撤销')
  }, [commit, setEditingCell, setSelection, toast])

  const restoreSeed = useCallback(() => {
    const next = seedItems()
    commit(next)
    setSelection([])
    setEditingCell(null)
    fit()
    toast('示例已放回，可以撤销')
  }, [commit, fit, setEditingCell, setSelection, toast])

  const acceptNotionPage = useCallback(
    async (page: NotionPage, at?: Point) => {
      const token = readStored(TOKEN_KEY)
      let excerpt = page.object === 'database' ? '数据库' : ''
      if (token) {
        try {
          excerpt = (await pageExcerpt(token, page.id)) || excerpt
        } catch {
          excerpt = excerpt || ''
        }
      }
      const el = viewportRef.current
      const cam = cameraRef.current
      const point = at ?? screenToWorld((el?.clientWidth ?? 800) / 2 - 40, (el?.clientHeight ?? 600) / 2, cam)
      const card: Item = {
        id: uid(),
        type: 'notion',
        x: point.x - 120,
        y: point.y - 74,
        w: 250,
        h: 150,
        z: nextZ(itemsRef.current),
        pageId: page.id,
        title: page.title,
        excerpt,
        url: page.url,
        icon: page.icon,
      }
      commit([...itemsRef.current, card])
      setSelection([card.id])
      setTool('select')
      toast(`已放入「${page.title}」`)
    },
    [commit, setSelection, setTool, toast],
  )

  const refreshNotionSelection = useCallback(async () => {
    const current = itemsRef.current.find((item) => item.id === selectionRef.current[0] && item.type === 'notion')
    if (!current || current.type !== 'notion') return
    const token = readStored(TOKEN_KEY)
    if (!token) {
      setNotionOpen(true)
      toast('先在右侧连接 Notion')
      return
    }
    try {
      const fresh = await refreshNotionPage(token, current.pageId)
      silent(
        itemsRef.current.map((item) =>
          item.id === current.id && item.type === 'notion'
            ? { ...item, title: fresh.title, icon: fresh.icon, url: fresh.url, excerpt: fresh.excerpt }
            : item,
        ),
      )
      toast('已按 Notion 更新这张卡片')
    } catch (error) {
      toast(error instanceof NotionError ? error.message : '没有更新成功')
    }
  }, [silent, toast])

  live.current = {
    name,
    items,
    selection,
    setSelection,
    tool,
    setTool,
    camera,
    background,
    setBackground,
    dots,
    setDots,
    setCamera,
    editingId,
    setEditingId,
    editingCell,
    setEditingCell,
    selectedCells,
    setSelectedCells,
    clearSelectedCells: () => {
      const table = itemsRef.current.find(item => item.id === selectionRef.current[0])
      if (table?.type !== 'table' || table.locked || selectedCells.length < 2) return
      commit(itemsRef.current.map(item => item === table ? clearCells(table, selectedCells) : item))
    },
    editingNode,
    setEditingNode,
    space,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    undo,
    redo,
    beginGesture,
    preview,
    commitGesture,
    beginEdit,
    commitEdit,
    commit,
    silent,
    deleteIds,
    duplicateIds,
    reorder,
    styleSelection,
    nudge,
    alignSelection,
    distributeSelection,
    toggleLock,
    groupSelection,
    ungroupSelection,
    prefs,
    patchPrefs,
    toast,
    notionOpen,
    setNotionOpen,
    helpOpen,
    setHelpOpen,
    menu,
    setMenu,
    viewportRef,
    itemsRef,
    selectionRef,
    cameraRef,
    toolRef,
    lastWorldRef,
    editingRef,
    freshEdit,
    prefsRef,
    fit,
    fitSelection,
    zoomBy,
    resetZoom,
    exportPng,
    dirty,
    fileLabel: filePath && !namesMatchPath(name, filePath) ? fileLabel(filePath) : null,
    saveFile,
    openFile,
    shareBoard,
    shareLinks,
    setShareLinks,
    viewOnly,
    previewLocked,
    setViewOnly: (next: boolean) => {
      if (!next && previewLocked) {
        toast('这个链接只能预览')
        return
      }
      if (next) {
        if (editingRef.current) commitEdit()
        setEditingId(null)
        setEditingCell(null)
        setSelection([])
        setMenu(null)
        setNotionOpen(false)
        setTool('hand')
      } else {
        setTool('select')
      }
      setViewOnlyState(next)
    },
    setName: (next: string) => {
      if (viewOnlyRef.current) return
      nameRef.current = next
      setName(next)
    },
    newBoard,
    syncFileName: async () => {
      await closeBoard()
    },
    openNewWindow,
    clearBoard,
    restoreSeed,
    acceptNotionPage,
    refreshNotionSelection,
    copyImage,
    copySelection,
    paste,
    placeImages,
    previewId,
    setPreview,
    openHome: () => {
      void closeBoard().then((ok) => {
        if (!ok) return
        if (!saveBoard(sessionIdRef.current, nameRef.current, itemsRef.current, cameraRef.current, backgroundRef.current, dotsRef.current) && !filePathRef.current) {
          toast('浏览器这次没能存下画板')
        }
        if (itemsRef.current.length > 0 || filePathRef.current) {
          const entry = rememberBoard({
            name: nameRef.current,
            path: filePathRef.current,
            sessionId: sessionIdRef.current,
            background: backgroundRef.current,
            items: itemsRef.current,
          })
          void captureLibraryThumb(entry.id, itemsRef.current, backgroundRef.current, dotsRef.current)
        }
        setLibrary(listLibrary())
        setHomeOpen(true)
      })
    },
  }

  useEffect(() => {
    if (!homeOpenRef.current || boot.items.length === 0) return
    // A cached board is not an open file. Only a successful read or save binds a path.
    if (listLibrary().some(entry => entry.sessionId === boot.sessionId)) return
    saveBoard(boot.sessionId, boot.name, boot.items, boot.camera, boot.background, boot.dots)
    setLibrary(listLibraryAfterRemember(boot.name, null, boot.items, boot.background, undefined, boot.sessionId, boot.dots))
  }, [boot])

  useEffect(() => {
    if (!homeOpen) return
    const refresh = () => setLibrary(listLibrary())
    const unsubscribe = watchLibrary(refresh)
    refresh()
    return unsubscribe
  }, [homeOpen])

  useEffect(() => {
    if (homeOpen) return
    const timer = window.setTimeout(() => {
      const session = sessionIdRef.current
      const prev = lastCache.current
      const sameContent = prev?.session === session && prev.items === items &&
        prev.background === background && prev.dots === dots
      // The home thumbnail fits all items and does not depend on the viewport.
      if (sameContent && prev.name === name) {
        if (prev.stored) saveView(session, camera)
        return
      }
      const stored = saveBoard(session, name, items, camera, background, dots)
      lastCache.current = { session, name, items, background, dots, stored }
      if (!stored && !filePathRef.current) {
        toast('浏览器这次没能存下画板')
        return
      }
      if (items.length > 0 || filePathRef.current || listLibrary().some(entry => entry.sessionId === sessionIdRef.current)) {
        const entry = rememberBoard({
          name,
          path: filePathRef.current,
          sessionId: sessionIdRef.current,
          background,
          items,
        })
        if (!sameContent || !entry.thumb) void captureLibraryThumb(entry.id, items, background, dots)
      }
    }, 180)
    return () => window.clearTimeout(timer)
  }, [name, items, camera, background, dots, toast, homeOpen])

  useEffect(() => {
    document.title = homeOpen ? '纸间' : `${dirty && !viewOnly ? '● ' : ''}${name || '未命名'}${viewOnly ? ' · 预览' : ''} · 纸间`
  }, [name, dirty, homeOpen, viewOnly])

  useEffect(() => {
    const bridge = window.zhijian
    if (!bridge?.onBeforeClose || !bridge.finishClose) return
    bridge.onBeforeClose(() => {
      if (homeOpenRef.current) {
        void bridge.finishClose?.(true)
        return
      }
      const changed = dirtyRef.current
      void closeBoard().then((ok) => {
        // The window may close before the debounced cache update runs.
        if (ok && changed && !homeOpenRef.current) {
          const stored = saveBoard(sessionIdRef.current, nameRef.current, itemsRef.current, cameraRef.current, backgroundRef.current, dotsRef.current)
          if (!filePathRef.current && itemsRef.current.length) {
            if (!stored) {
              toast('草稿未能缓存，请先另存为文件')
              return bridge.finishClose?.(false)
            }
            rememberBoard({ name: nameRef.current, path: null, sessionId: sessionIdRef.current, background: backgroundRef.current, items: itemsRef.current })
          }
        }
        return bridge.finishClose?.(ok)
      })
    })
  }, [closeBoard])

  useEffect(() => {
    const isBoardFile = (file: File) => /\.json$/i.test(file.name)
    const onDragOver = (event: DragEvent) => {
      if (![...(event.dataTransfer?.types ?? [])].includes('Files')) return
      event.preventDefault()
    }
    const onDrop = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])]
      const boardFiles = files.filter(isBoardFile)
      if (!boardFiles.length) return
      event.preventDefault()
      void openDroppedFile(boardFiles[0])
      if (boardFiles.length > 1) toast('一次先打开第一个白板文件')
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [openDroppedFile, toast])

  useEffect(() => {
    let cancel = false
    const refit = () => {
      if (cancel) return
      const prev = itemsRef.current
      const next = prev.map((item) => (item.type === 'text' ? fitTextItem(item) : item))
      if (sameItems(prev, next)) return
      const clean = sameBoard(snapshot(nameRef.current), savedBoardRef.current)
      itemsRef.current = next
      setItems(next)
      if (clean) markSaved(snapshot(nameRef.current))
    }
    if (document.fonts?.ready) void document.fonts.ready.then(refit)
    else refit()
    return () => {
      cancel = true
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const api = live.current
      const key = event.key.toLowerCase()
      const meta = event.metaKey || event.ctrlKey
      if (homeOpenRef.current) {
        if (meta && (key === 'o' || key === 'n')) {
          event.preventDefault()
          if (key === 'o') void api.openFile()
          else api.newBoard()
        }
        return
      }
      if (api.viewOnly) {
        if (event.key === 'Escape' && api.previewId) {
          event.preventDefault()
          api.setPreview(null)
          return
        }
        if (event.key === ' ') {
          event.preventDefault()
          if (!event.repeat) setSpace(true)
          return
        }
        if (meta && (event.code === 'Digit0' || key === '0')) {
          event.preventDefault()
          api.resetZoom()
          return
        }
        if (key === '=' || key === '+') api.zoomBy(1.08)
        if (key === '-' || key === '_') api.zoomBy(1 / 1.08)
        if (event.shiftKey && (event.code === 'Digit1' || key === '!' || key === '1')) {
          event.preventDefault()
          api.fit()
        }
        if (key === '?') api.setHelpOpen(true)
        return
      }
      if (meta && (key === 's' || key === 'o' || key === 'n') && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault()
        if (api.editingRef.current) api.commitEdit()
        if (key === 'o') void api.openFile()
        else if (key === 'n') api.newBoard()
        else void api.saveFile(event.shiftKey)
        return
      }
      if (event.key === 'Escape' && api.previewId) {
        event.preventDefault()
        api.setPreview(null)
        return
      }
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'VIDEO' || target.isContentEditable) return
      }
      if (api.previewId) return
      if (!event.isComposing && handleMarkShortcut(api, event)) {
        event.preventDefault()
        return
      }
      if (event.key === ' ') {
        event.preventDefault()
        if (!event.repeat) setSpace(true)
        return
      }
      if (event.key === 'Escape') {
        if (api.editingRef.current) {
          api.commitEdit()
          api.setEditingId(null)
          return
        }
        if (api.helpOpen) {
          api.setHelpOpen(false)
          return
        }
        if (api.menu) {
          api.setMenu(null)
          return
        }
        if (api.tool !== 'select') {
          api.setTool('select')
          return
        }
        if (api.selectedCells.length > 1) {
          api.setEditingCell(api.editingCell)
          return
        }
        api.setSelection([])
        return
      }
      if (meta && key === 'z' && !event.shiftKey) {
        event.preventDefault()
        api.undo()
        return
      }
      if (meta && ((key === 'z' && event.shiftKey) || key === 'y')) {
        event.preventDefault()
        api.redo()
        return
      }
      if (meta && key === 'd') {
        event.preventDefault()
        api.duplicateIds(api.selectionRef.current)
        return
      }
      if (meta && key === 'c') {
        event.preventDefault()
        if(event.shiftKey) void api.copyImage()
        else api.copySelection()
        return
      }
      if (meta && key === 'a') {
        event.preventDefault()
        api.setSelection(api.itemsRef.current.map((item) => item.id))
        return
      }
      if (meta && key === 'g') {
        event.preventDefault()
        if (event.shiftKey) api.ungroupSelection()
        else api.groupSelection()
        return
      }
      if (meta && key === 'l') {
        event.preventDefault()
        api.toggleLock()
        return
      }
      if (meta && (event.code === 'Digit0' || key === '0')) {
        event.preventDefault()
        api.resetZoom()
        return
      }
      if (key === 'backspace' || key === 'delete') {
        event.preventDefault()
        if (event.repeat) return
        if (api.selectedCells.length > 1) {
          api.clearSelectedCells()
          return
        }
        const cell = selectedCell(api.itemsRef.current, api.selectionRef.current, api.editingCell)
        if (cell) {
          const table = api.itemsRef.current.find(item => item.id === cell.tableId)
          if (table?.type === 'table') {
            if (table.locked) return api.toast('请先解锁表格')
            const next = table.cellMedia[cellIndex(table, cell)] ? clearCellMedia(table, cell) : clearCells(table, [cell])
            api.commit(api.itemsRef.current.map(item => item === table ? next : item))
            return
          }
        }
        api.deleteIds(api.selectionRef.current)
        return
      }
      if (key === ']' || key === '[') {
        api.reorder(api.selectionRef.current, key === ']' ? 'front' : 'back')
        return
      }
      if (event.key.startsWith('Arrow')) {
        event.preventDefault()
        if (api.editingCell && (event.shiftKey || api.selectedCells.length > 1)) {
          const table = api.itemsRef.current.find(item => item.id === api.selectionRef.current[0])
          if (table?.type === 'table' && !table.locked && !table.groupId) {
            const last = api.selectedCells[api.selectedCells.length - 1]
            const row = clamp(last.row + Number(key === 'arrowdown') - Number(key === 'arrowup'), 0, table.rows - 1)
            const col = clamp(last.col + Number(key === 'arrowright') - Number(key === 'arrowleft'), 0, table.cols - 1)
            api.setSelectedCells(event.shiftKey ? cellRange(api.editingCell, { row, col }) : [{ row, col }])
            return
          }
        }
        const step = event.shiftKey ? 24 : 4
        const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
        if (delta) api.nudge(delta[0], delta[1])
        return
      }
      if (key === '=' || key === '+') {
        api.zoomBy(1.08)
        return
      }
      if (key === '-' || key === '_') {
        api.zoomBy(1 / 1.08)
        return
      }
      if (event.shiftKey && (event.code === 'Digit1' || key === '!' || key === '1')) {
        event.preventDefault()
        api.fit()
        return
      }
      if (event.shiftKey && (event.code === 'Digit2' || key === '@' || key === '2')) {
        event.preventDefault()
        api.fitSelection()
        return
      }
      if (key === '?') {
        api.setHelpOpen(true)
        return
      }
      if (key === 'enter' && api.selectionRef.current.length === 1) {
        const item = api.itemsRef.current.find((entry) => entry.id === api.selectionRef.current[0])
        if (item?.type === 'video') {
          api.setPreview(item.id)
          return
        }
        if (item?.locked) {
          api.toast('先解锁，再编辑')
          return
        }
        if (item?.type === 'mind') {
          api.freshEdit.current = null
          api.setEditingNode(item.root.id)
          api.setEditingId(item.id)
          return
        }
        if (item?.type === 'table') {
          api.freshEdit.current = null
          api.setEditingCell(api.editingCell && cellIndex(item, api.editingCell) >= 0 ? api.editingCell : { row: 0, col: 0 })
          api.setEditingId(item.id)
          return
        }
        if (item?.type === 'arrow') {
          document.querySelector<HTMLInputElement>('.line-label')?.select()
          return
        }
        if (item && item.type !== 'path' && item.type !== 'notion' && item.type !== 'image') {
          api.freshEdit.current = null
          api.setEditingId(item.id)
        }
        return
      }
      if (meta || event.altKey) return
      const shortcuts: Record<string, Tool> = {
        v: 'select',
        h: 'hand',
        n: 'sticky',
        t: 'text',
        r: 'rect',
        o: 'ellipse',
        d: 'diamond',
        b: 'table',
        m: 'mind',
        l: 'arrow',
        p: 'pen',
        e: 'eraser',
        f: 'frame',
        x: 'trash',
      }
      if(key==='r') api.patchPrefs({figure:undefined})
      if (shortcuts[key]) api.setTool(shortcuts[key])
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') setSpace(false)
    }
    const onBlur = () => setSpace(false)
    const onPaste = (event: ClipboardEvent) => {
      if (live.current.viewOnly || live.current.previewId || homeOpenRef.current) return
      const target = event.target
      const images = filesFromClipboard(event.clipboardData)
      const cell = selectedCell(itemsRef.current, selectionRef.current, live.current.editingCell)
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || target.isContentEditable || (tag === 'TEXTAREA' && !(cell && images.length))) return
      }
      event.preventDefault()
      if (images.length) void live.current.placeImages(images, undefined, cell)
      else live.current.paste()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('paste', onPaste)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return (
    <BoardProvider value={live.current}>
      <div className={`app ${notionOpen ? 'notion-open' : ''}`}>
        {!homeOpen && <>
          <BoardCanvas />
          <TopBar />
          <Toolbar />
          <PenBar />
          <ArrowBar />
          <SelectionBar />
          <Minimap />
        </>}
        <NotionPanel />
        {helpOpen && <HelpDialog />}
        {shareLinks && <ShareDialog />}
        {menu && <Menu />}
        <VideoPreview />
        <p className="hint">{viewOnly ? '仅预览 · 滚轮平移 · Ctrl 滚轮缩放' : '滚轮平移 · Ctrl 滚轮缩放 · 按 ? 看快捷键'}</p>
        {homeOpen && (
          <HomePage
            entries={library}
            canContinue={items.length > 0 || !!filePath}
            continueName={name}
            onContinue={continueEditing}
            onCreate={() => {
              if (items.length === 0 && !filePath && !dirty) {
                setHomeOpen(false)
                return
              }
              void openNewWindow()
            }}
            onOpen={() => void openFile()}
            onOpenEntry={(entry) => void openLibraryEntry(entry)}
            onToggleFavorite={(id) => setLibrary(toggleFavorite(id))}
            onForget={(id) => setLibrary(forgetEntry(id))}
            onShare={(entry) => void shareLibraryEntry(entry)}
          />
        )}
        {message && <div className="toast">{message}</div>}
        <span className="epoch" hidden>
          {epoch}
        </span>
      </div>
    </BoardProvider>
  )
}
