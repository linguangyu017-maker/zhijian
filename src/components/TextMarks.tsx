import { useBoard, type BoardApi } from '../context'
import { findMindNode, mindAnchor, refitMind } from '../mind'
import { writeEditable } from '../model'
import { cellIndex } from '../cellMedia'
import { expand, markButtons, markShortcut, markStyle, pack, readMarks, setMark } from '../rich'
import type { Item, MindNode, TextMark } from '../types'

type Formattable = Extract<Item, { fontSize: number }>

export function MarkButtons({ pressed, toggle }: {
  pressed: (key: TextMark) => boolean
  toggle: (key: TextMark) => void
}) {
  return (
    <span className="text-marks" role="group" aria-label="文字样式">
      {markButtons.map(([key, letter, label]) => (
        <button key={key} type="button" title={label + '  Ctrl+' + letter} aria-label={label}
          aria-pressed={pressed(key)} style={markStyle({ [key]: true })}
          onMouseDown={e => e.preventDefault()} onClick={() => toggle(key)}>
          {letter}
        </button>
      ))}
    </span>
  )
}

function selectionMarks(board: BoardApi) {
  const selected = board.itemsRef.current.filter((item): item is Formattable =>
    board.selectionRef.current.includes(item.id) && !item.locked && 'fontSize' in item)
  const single = board.selectionRef.current.length === 1
  const cells = single ? board.selectedCells : []
  const nodeId = single ? board.editingNode : null

  function pressed(key: TextMark) {
    return selected.every(item => {
      if (item.type === 'table') {
        if (cells.length) return cells.every(cell => item.cellMarks?.[cellIndex(item, cell)]?.[key])
        return !!item.cellMarks?.every(m => m?.[key])
      }
      if (item.type === 'mind') return !!findMindNode(item.root, nodeId ?? item.root.id)?.marks?.[key]
      if (!item.text) return !!item.emptyMarks?.[key]
      return item.runs?.reduce((n, r) => n + (r.format[key] ? r.end - r.start : 0), 0) === item.text.length
    })
  }

  function toggle(key: TextMark) {
    if (board.viewOnly || !selected.length) return
    const enabled = !pressed(key)
    function apply(item: Formattable): Item {
      if (item.type === 'table') {
        const indices = new Set(cells.map(cell => cellIndex(item, cell)))
        const marks = item.cells.map((_, i) => {
          const old = item.cellMarks?.[i]
          if (indices.size && !indices.has(i)) return old ?? null
          return readMarks(setMark(old, key, enabled)) ?? null
        })
        return { ...item, cellMarks: marks.some(Boolean) ? marks : undefined }
      }
      if (item.type === 'mind') {
        const update = (node: MindNode): MindNode => node.id === (nodeId ?? item.root.id)
          ? { ...node, marks: readMarks(setMark(node.marks, key, enabled)) }
          : { ...node, children: node.children.map(update) }
        return refitMind({ ...item, root: update(item.root) }, mindAnchor(item))
      }
      if (!item.text) return { ...item, emptyMarks: readMarks(setMark(item.emptyMarks, key, enabled)) }
      const runs = pack(expand(item.text, item.runs).map(f => setMark(f, key, enabled)))
      return writeEditable({ ...item, runs }, item.text)
    }
    const next = board.itemsRef.current.map(item => 'fontSize' in item && selected.includes(item) ? apply(item) : item)
    if (board.editingId) board.preview(next)
    else board.commit(next)
  }
  return { pressed, toggle, available: selected.length > 0 }
}

export function SelectionMarks() {
  const marks = selectionMarks(useBoard())
  return marks.available ? <MarkButtons {...marks} /> : null
}

export function handleMarkShortcut(board: BoardApi, event: Parameters<typeof markShortcut>[0]) {
  const key = markShortcut(event)
  if (!key) return false
  const marks = selectionMarks(board)
  if (!marks.available) return false
  marks.toggle(key)
  return true
}
