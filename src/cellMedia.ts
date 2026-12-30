import type { CellMedia, CellTarget, Item, TableCell, TableItem } from './types'

export function readCellMedia(raw: unknown): CellMedia | null {
  if (!raw || typeof raw !== 'object') return null
  const { type, src, name, poster } = raw as Record<string, unknown>
  if (typeof src !== 'string') return null
  const title = typeof name === 'string' ? name.slice(0, 80) : ''
  if (type === 'image' && src.startsWith('data:image/')) return { type, src, name: title || '图片' }
  if (type === 'video' && src.startsWith('data:video/') && typeof poster === 'string' && poster.startsWith('data:image/')) {
    return { type, src, poster, name: title || '视频' }
  }
  return null
}

export function cellIndex(table: TableItem, cell: TableCell) {
  if (cell.row < 0 || cell.row >= table.rows || cell.col < 0 || cell.col >= table.cols) return -1
  return cell.row * table.cols + cell.col
}

export function selectedCell(items: Item[], selection: string[], cell: TableCell | null): CellTarget | undefined {
  if (!cell || selection.length !== 1) return
  const table = items.find(item => item.id === selection[0])
  if (table?.type === 'table' && cellIndex(table, cell) >= 0) return { ...cell, tableId: table.id }
}

export function fillCells(table: TableItem, cell: TableCell, media: CellMedia[]) {
  const start = cellIndex(table, cell)
  const cellMedia = table.cellMedia.slice()
  let count = 0
  // Single inserts replace the selected attachment. Batch inserts never overwrite.
  for (let i = start; i >= 0 && i < cellMedia.length && count < media.length; i++) {
    if (media.length > 1 && cellMedia[i]) continue
    cellMedia[i] = readCellMedia(media[count++])
  }
  return { table: { ...table, cellMedia }, count }
}

export function cellPreviewId(table: TableItem, index: number) {
  return 'cell:' + table.id + ':' + index
}

export function clearCellMedia(table: TableItem, cell: TableCell): TableItem {
  const index = cellIndex(table, cell)
  if (table.locked || !table.cellMedia[index]) return table
  const cellMedia = table.cellMedia.slice()
  cellMedia[index] = null
  return { ...table, cellMedia }
}

export function previewMedia(items: Item[], id: string | null): CellMedia | null {
  if (!id) return null
  for (const item of items) {
    if ((item.type === 'video' || item.type === 'image') && item.id === id) return item
    if (item.type === 'table' && id.startsWith('cell:' + item.id + ':')) {
      const index = Number(id.slice(id.lastIndexOf(':') + 1))
      if (cellPreviewId(item, index) === id) return item.cellMedia[index] ?? null
    }
  }
  return null
}
