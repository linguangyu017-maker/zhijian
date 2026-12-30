import type { TableItem } from './types'

export type TableAxis = 'row' | 'col'
export type Divider = { axis: TableAxis; index: number }
export const MIN_TRACK = { col: 32, row: 24 }

export function readSizes(values: unknown, count: number): number[] | undefined {
  if (!Array.isArray(values) || values.length !== count ||
    !values.every(n => Number.isFinite(n) && n > 0 && n <= 8000)) return
  return values
}

const sum = (sizes: number[]) => sizes.reduce((total, size) => total + size, 0)

// Scaling the whole table changes its box. Keep the proportions of all tracks.
function fit(sizes: number[] | undefined, count: number, extent: number) {
  if (!sizes) return Array<number>(count).fill(extent / count)
  const total = sum(sizes)
  if (total === extent) return sizes.slice()
  return sizes.map(size => size / total * extent)
}

function edges(sizes: number[]) {
  const offsets = [0]
  for (const size of sizes) offsets.push(offsets[offsets.length - 1] + size)
  return offsets
}

export function tableLayout(table: TableItem) {
  const widths = fit(table.colWidths, table.cols, table.w)
  const heights = fit(table.rowHeights, table.rows, table.h)
  return { widths, heights, x: edges(widths), y: edges(heights) }
}

export function withTableSizes(table: TableItem, widths: number[], heights: number[]): TableItem {
  const w = Math.min(8000, sum(widths))
  const h = Math.min(8000, sum(heights))
  // Keep the top-left corner fixed even when the table is rotated.
  const angle = (table.rotation ?? 0) * Math.PI / 180
  const dx = (w - table.w) / 2
  const dy = (h - table.h) / 2
  return {
    ...table, w, h,
    x: table.x + (Math.cos(angle) - 1) * dx - Math.sin(angle) * dy,
    y: table.y + Math.sin(angle) * dx + (Math.cos(angle) - 1) * dy,
    colWidths: widths, rowHeights: heights,
  }
}

export function resizeTrack(table: TableItem, { axis, index }: Divider, delta: number) {
  const { widths, heights } = tableLayout(table)
  const sizes = axis === 'col' ? widths : heights
  const current = sizes[index]
  const min = Math.min(current, MIN_TRACK[axis])
  const max = current + 8000 - (axis === 'col' ? table.w : table.h)
  sizes[index] = Math.max(min, Math.min(max, current + delta))
  return sizes[index] === current ? table : withTableSizes(table, widths, heights)
}
