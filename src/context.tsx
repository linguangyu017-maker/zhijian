import { createContext, useContext } from 'react'
import type { Dispatch, MutableRefObject, ReactNode, RefObject, SetStateAction } from 'react'
import type { NotionPage } from './notion'
import type { Camera, CellTarget, DistributeAxis, Item, ObjectAlign, Point, Prefs, StylePatch, TableCell, Tool } from './types'

export type BoardApi = {
  name: string
  setName: (name: string) => void
  items: Item[]
  selection: string[]
  setSelection: Dispatch<SetStateAction<string[]>>
  tool: Tool
  setTool: (tool: Tool) => void
  camera: Camera
  setCamera: (camera: Camera) => void
  background: string
  setBackground: (color: string) => void
  dots: boolean
  setDots: (dots: boolean) => void
  editingId: string | null
  setEditingId: (id: string | null) => void
  editingCell: TableCell | null
  selectedCells: TableCell[]
  setSelectedCells: (cells: TableCell[]) => void
  clearSelectedCells: () => void
  setEditingCell: (cell: TableCell | null) => void
  editingNode: string | null
  setEditingNode: (id: string | null) => void
  space: boolean
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  beginGesture: () => void
  preview: (items: Item[]) => void
  commitGesture: () => void
  beginEdit: () => void
  commitEdit: () => void
  commit: (items: Item[]) => void
  silent: (items: Item[]) => void
  deleteIds: (ids: string[]) => void
  duplicateIds: (ids: string[]) => void
  reorder: (ids: string[], dir: 'front' | 'back') => void
  styleSelection: (patch: StylePatch) => void
  nudge: (dx: number, dy: number) => void
  alignSelection: (kind: ObjectAlign) => void
  distributeSelection: (axis: DistributeAxis) => void
  toggleLock: () => void
  groupSelection: () => void
  ungroupSelection: () => void
  fitSelection: () => void
  prefs: Prefs
  patchPrefs: (patch: Partial<Prefs>) => void
  toast: (message: string) => void
  notionOpen: boolean
  setNotionOpen: (open: boolean) => void
  helpOpen: boolean
  setHelpOpen: (open: boolean) => void
  menu: { x: number; y: number } | null
  setMenu: (menu: { x: number; y: number } | null) => void
  viewportRef: RefObject<HTMLDivElement | null>
  itemsRef: MutableRefObject<Item[]>
  selectionRef: MutableRefObject<string[]>
  cameraRef: MutableRefObject<Camera>
  toolRef: MutableRefObject<Tool>
  lastWorldRef: MutableRefObject<Point | null>
  editingRef: MutableRefObject<string | null>
  freshEdit: MutableRefObject<string | null>
  prefsRef: MutableRefObject<Prefs>
  fit: () => void
  zoomBy: (factor: number) => void
  resetZoom: () => void
  exportPng: () => void
  dirty: boolean
  fileLabel: string | null
  saveFile: (saveAs?: boolean) => Promise<void>
  openFile: () => Promise<void>
  shareBoard: () => Promise<void>
  shareLinks: { preview: string; edit: string } | null
  setShareLinks: (links: { preview: string; edit: string } | null) => void
  viewOnly: boolean
  previewLocked: boolean
  setViewOnly: (viewOnly: boolean) => void
  newBoard: () => void
  syncFileName: () => Promise<void>
  openNewWindow: () => Promise<void>
  clearBoard: () => void
  restoreSeed: () => void
  acceptNotionPage: (page: NotionPage, at?: Point) => Promise<void>
  refreshNotionSelection: () => Promise<void>
  copyImage: () => Promise<void>
  copySelection: () => void
  paste: (at?: Point | null) => void
  placeImages: (files: File[], at?: Point, target?: CellTarget) => Promise<void>
  previewId: string | null
  setPreview: (id: string | null) => void
  openHome: () => void
}

const BoardContext = createContext<BoardApi | null>(null)

export function BoardProvider({ value, children }: { value: BoardApi; children: ReactNode }) {
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>
}

export function useBoard() {
  const ctx = useContext(BoardContext)
  if (!ctx) throw new Error('纸间还没有准备好')
  return ctx
}
