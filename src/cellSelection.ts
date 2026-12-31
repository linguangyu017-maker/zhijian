import type { TableCell, TableItem } from './types'
import { cellIndex } from './cellMedia'
import type { TableAxis } from './tableLayout'

export function fullTracks(table: TableItem, cells: TableCell[], axis: TableAxis) {
  const size = axis === 'col' ? table.rows : table.cols
  const counts = new Map<number, number>()
  for (const cell of cells) counts.set(cell[axis], (counts.get(cell[axis]) ?? 0) + 1)
  return [...counts.keys()].filter(i => counts.get(i) === size)
}

export function sameCell(a: TableCell, b: TableCell) {
  return a.row === b.row && a.col === b.col
}

// First cell anchors repeated Shift selections. The last one follows the pointer or arrows.
export function cellRange(anchor: TableCell, end: TableCell) {
  const cells: TableCell[] = []
  const down = end.row >= anchor.row ? 1 : -1
  const right = end.col >= anchor.col ? 1 : -1
  for (let row = anchor.row; row !== end.row + down; row += down) {
    for (let col = anchor.col; col !== end.col + right; col += right) cells.push({ row, col })
  }
  return cells
}

export function toggleCell(cells: TableCell[], target: TableCell) {
  const kept = cells.filter(cell => !sameCell(cell, target))
  return kept.length === cells.length ? [...cells, target] : kept
}

export function clearCells(table: TableItem, selected: TableCell[]) {
  if (table.locked) return table
  const cells = table.cells.slice()
  const cellMedia = table.cellMedia.slice()
  for (const cell of selected) {
    const index = cellIndex(table, cell)
    if (index < 0) continue
    cells[index] = ''
    cellMedia[index] = null
  }
  return { ...table, cells, cellMedia }
}
