import { useBoard } from '../context'
import { cellRange, fullTracks } from '../cellSelection'
import { insertTableTrack, TABLE_MAX_COLS, TABLE_MAX_ROWS } from '../model'
import { tableLayout, type Divider, type TableAxis } from '../tableLayout'
import type { TableItem } from '../types'

export function TableGuides({ table, active }: { table: TableItem; active: Divider | null }) {
  const board = useBoard()
  const { zoom, panX, panY } = board.camera
  const { x, y } = tableLayout(table)

  function selectTrack(axis: TableAxis, index: number, extend: boolean) {
    board.commitEdit()
    board.setEditingId(null)
    const start = extend ? board.editingCell?.[axis] ?? index : index
    board.setSelectedCells(axis === 'col'
      ? cellRange({ row: 0, col: start }, { row: table.rows - 1, col: index })
      : cellRange({ row: start, col: 0 }, { row: index, col: table.cols - 1 }))
  }

  function headers(axis: TableAxis, offsets: number[]) {
    const column = axis === 'col'
    const selected = fullTracks(table, board.selectedCells, axis)
    return offsets.slice(1).map((end, i) => {
      const start = offsets[i] * zoom
      const size = end * zoom - start
      const label = `选择第 ${i + 1} ${column ? '列' : '行'}`
      return <button key={axis + i} type="button" className={`table-header header-${axis}`}
        aria-label={label} title={label} aria-pressed={selected.includes(i)}
        style={column ? { left: start, width: size } : { top: start, height: size }}
        onPointerDown={event => { event.preventDefault(); event.stopPropagation() }}
        onPointerUp={event => event.stopPropagation()}
        onDoubleClick={event => event.stopPropagation()}
        onClick={event => selectTrack(axis, i, event.shiftKey)}
        onContextMenu={event => {
          event.preventDefault()
          event.stopPropagation()
          if (!selected.includes(i)) selectTrack(axis, i, false)
          board.setMenu({ x: event.clientX, y: event.clientY })
        }} />
    })
  }

  function insert(axis: TableAxis, index: number) {
    board.setEditingId(null)
    board.commit(board.itemsRef.current.map(item => item.id === table.id && item.type === 'table'
      ? insertTableTrack(item, axis, index) : item))
    const { row = 0, col = 0 } = board.editingCell ?? {}
    board.setEditingCell(axis === 'col' ? { row, col: index } : { row: index, col })
  }

  function guides(axis: TableAxis, offsets: number[], limit: number) {
    const column = axis === 'col'
    const count = offsets.length - 1
    return offsets.slice(1).map((offset, i) => {
      const hot = active?.axis === axis && active.index === i
      const canInsert = i + 1 < count && count < limit
      if (!hot && !canInsert) return null
      const name = column ? '列' : '行'
      const span = canInsert ? Math.min(26, (offset - offsets[i]) * zoom / 2, (offsets[i + 2] - offset) * zoom / 2) : 0
      return (
        <div key={axis + i} className={`table-guide guide-${axis} ${hot ? 'hot' : ''}`}
          style={column ? { left: offset * zoom } : { top: offset * zoom }}>
          {canInsert && <button type="button" aria-label={`在第 ${i + 1} ${name}后插入${name}`} data-label={'插入' + name}
            style={column ? { width: span } : { height: span }}
            onPointerDown={event => { event.preventDefault(); event.stopPropagation() }}
            onPointerUp={event => event.stopPropagation()}
            onDoubleClick={event => event.stopPropagation()}
            onClick={() => insert(axis, i + 1)}>+</button>}
        </div>
      )
    })
  }

  return (
    <div className="table-guides" style={{
      left: table.x * zoom + panX, top: table.y * zoom + panY,
      width: table.w * zoom, height: table.h * zoom, transform: `rotate(${table.rotation ?? 0}deg)`,
    }}>
      {headers('col', x)}
      {headers('row', y)}
      {guides('col', x, TABLE_MAX_COLS)}
      {guides('row', y, TABLE_MAX_ROWS)}
    </div>
  )
}
