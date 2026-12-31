import { memo, type CSSProperties } from 'react'
import { tableLayout } from '../tableLayout'
import { useBoard } from '../context'
import { contrastInk, inkOn } from '../geometry'
import { tableCellFill } from '../model'
import { addMindChild, canGrowMind, findMindNode, layoutMind, mindAnchor, mindCurve, mindLabel, mindLinks, refitMind, removeMindNode } from '../mind'
import type { AlignX, AlignY, Item, MindItem, MindSide, TableCell } from '../types'
import { fontStack } from '../types'

function alignBox(alignX: AlignX, alignY: AlignY): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: alignY === 'top' ? 'flex-start' : alignY === 'bottom' ? 'flex-end' : 'center',
    alignItems: 'stretch',
    textAlign: alignX,
  }
}

function placed(item: Item): CSSProperties {
  return {
    left: item.x,
    top: item.y,
    width: item.w,
    height: item.h,
    zIndex: item.z,
    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
    transformOrigin: 'center',
  }
}

import { figurePath, padding } from '../flow'
import { RichText } from './RichEditor'
import { markStyle } from '../rich'
type ItemProps = {
  item: Item
  background: string
  editing: boolean
  cell?: TableCell | null
  selectedCells?: TableCell[]
  selected: boolean
  dropCell?: TableCell
}

export const ItemView = memo(function ItemView({ item, background, editing, cell, selectedCells, selected, dropCell }: ItemProps) {
  if (item.type === 'arrow' || item.type === 'path') return null
  const style = placed(item)
  if (item.type === 'sticky') {
    return (
      <div className="item sticky" style={{ ...style, background: item.color }}>
        <span className="fold" />
        <div className={`body ${editing ? 'hidden' : ''} ${item.text ? '' : 'ghost'}`} style={{ ...alignBox(item.alignX, item.alignY), fontSize: item.fontSize, fontFamily: fontStack(item.fontFamily) }}>
          <div>{item.text ? <RichText item={item}/> : '写点什么'}</div>
        </div>
      </div>
    )
  }
  if (item.type === 'text') {
    const display = item.fontSize >= 36
    return (
      <div className={`item text-item ${display ? 'display' : ''}`} style={{ ...style, color: item.color, fontSize: item.fontSize, fontFamily: fontStack(item.fontFamily), ...alignBox(item.alignX, item.alignY) }}>
        <div className={`${editing ? 'hidden' : ''} ${item.text ? '' : 'ghost'}`}>{item.text ? <RichText item={item}/> : '文字'}</div>
      </div>
    )
  }
  if (item.type === 'image') {
    const gif = item.src.startsWith('data:image/gif')
    return (
      <div className="item image-item" style={style}>
        <img src={item.src} alt={item.name} draggable={false} />
        {gif && <span className="gif-mark">GIF</span>}
      </div>
    )
  }
  if (item.type === 'video') {
    return (
      <div className="item video-item" style={style}>
        <img src={item.poster} alt={item.name} draggable={false} />
        <span className="play-mark" />
      </div>
    )
  }
  if (item.type === 'frame') {
    return (
      <div className="item frame" style={{ ...style, borderColor: item.color, color: item.color }}>
        <div className={`frame-title ${editing ? 'hidden' : ''}`}>{item.title || '未命名画框'}</div>
      </div>
    )
  }
  if (item.type === 'table') {
    const layout = tableLayout(item)
    const range = selectedCells && selectedCells.length > 1
      ? new Set(selectedCells.map(c => c.row * item.cols + c.col)) : null
    const ink = inkOn(item.fill, background)
    const wash = ink === '#221E1A' ? 'rgba(34, 30, 26, 0.07)' : 'rgba(251, 248, 243, 0.14)'
    return (
      <div
        className="item table-item"
        style={{
          ...style,
          background: item.fill === 'transparent' ? 'transparent' : item.fill,
          borderColor: item.stroke,
          color: ink,
          gridTemplateColumns: layout.widths.map(w => w + 'px').join(' '),
          gridTemplateRows: layout.heights.map(h => h + 'px').join(' '),
          fontSize: item.fontSize,
          fontFamily: fontStack(item.fontFamily),
        }}
      >
        {Array.from({ length: item.rows * item.cols }, (_, index) => {
          const row = Math.floor(index / item.cols)
          const col = index % item.cols
          const hidden = editing && cell?.row === row && cell.col === col
          const custom = tableCellFill(item, index)
          const active = !!cell && cell.row === row && cell.col === col
          const media = item.cellMedia[index]
          const dropping = dropCell?.row === row && dropCell.col === col
          return (
            <div
              key={index}
              className={`table-cell ${row === 0 ? 'head' : ''} ${active ? 'on' : ''} ${range?.has(index) ? 'in-range' : ''} ${dropping ? 'drop-cell' : ''}`}
              style={{
                ...alignBox(item.alignX, item.alignY),
                borderColor: item.stroke,
                background: custom || (row === 0 ? wash : undefined),
                color: custom ? contrastInk(custom) : undefined,
              }}
            >
              {!hidden && media && (
                <div className="cell-media" style={{ right: item.cells[index] ? '56%' : 3 }}>
                  <img src={media.type === 'video' ? media.poster : media.src} alt={media.name} draggable={false} />
                  {media.type === 'video' && <span className="cell-play">▶</span>}
                </div>
              )}
              <span className={hidden ? 'hidden' : ''} style={{ ...markStyle(item.cellMarks?.[index]), marginLeft: media ? '45%' : undefined }}>{item.cells[index] ?? ''}</span>
            </div>
          )
        })}
      </div>
    )
  }
  if (item.type === 'mind') return <MindView item={item} editing={editing} selected={!!selected && !item.locked} style={style} />
  if (item.type === 'notion') {
    return (
      <article className="item notion-card" style={style}>
        <header>
          <span className="notion-icon">{item.icon || '📄'}</span>
          <strong>{item.title}</strong>
        </header>
        <p>{item.excerpt || '来自 Notion 的页面'}</p>
        {item.url ? (
          <a className="notion-link" href={item.url} target="_blank" rel="noreferrer" onPointerDown={(event) => event.stopPropagation()}>
            在 Notion 打开
          </a>
        ) : (
          <span className="notion-link muted">没有链接</span>
        )}
      </article>
    )
  }
  const [px,pt,pb]=padding(item)
  const ink = inkOn(item.fill, background)
  return (
    <div className={`item shape ${item.type}`} style={{ ...style, color: ink }}>
      {item.figure ? <svg className="diamond-svg"><path d={figurePath(item.figure,item.w,item.h)} fill={item.fill} stroke={item.stroke} strokeWidth="1.8" strokeLinejoin="round"/></svg> : item.type === 'diamond' ? (
        <svg className="diamond-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon points="50,1.5 98.5,50 50,98.5 1.5,50" fill={item.fill} stroke={item.stroke} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <div className="shape-face" style={{ background: item.fill === 'transparent' ? 'transparent' : item.fill, borderColor: item.stroke }} />
      )}
      {(item.text || editing) && (
        <div className={`shape-label ${editing ? 'hidden' : ''}`} style={{ inset: (pt*100)+'% '+(px*100)+'% '+(pb*100)+'%', ...alignBox(item.alignX, item.alignY), fontSize: item.fontSize, fontFamily: fontStack(item.fontFamily) }}>
          <div><RichText item={item}/></div>
        </div>
      )}
    </div>
  )
})

function MindView({ item, editing, selected, style }: { item: MindItem; editing: boolean; selected: boolean; style: CSSProperties }) {
  const board = useBoard()
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const ink = contrastInk(item.fill)
  const nodeId = editing ? board.editingNode ?? item.root.id : null
  const grow = (parentId: string, side?: MindSide) => {
    const current = board.itemsRef.current.find((entry) => entry.id === item.id && entry.type === 'mind')
    if (!current || current.type !== 'mind') return
    if (!canGrowMind(current.root, parentId)) {
      board.toast('这张导图已经够密了')
      return
    }
    const added = addMindChild(current.root, parentId, side)
    if (!added) return
    const next = refitMind({ ...current, root: added.root }, mindAnchor(current))
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id ? next : entry)))
    board.setSelection([item.id])
    board.freshEdit.current = item.id
    board.setEditingNode(added.id)
    board.setEditingId(item.id)
  }
  const drop = (id: string) => {
    const current = board.itemsRef.current.find((entry) => entry.id === item.id && entry.type === 'mind')
    if (!current || current.type !== 'mind') return
    const root = removeMindNode(current.root, id)
    if (!root) return
    const next = refitMind({ ...current, root }, mindAnchor(current))
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id ? next : entry)))
    if (board.editingNode === id) board.setEditingId(null)
  }
  return (
    <div className="item mind-map" style={style}>
      <svg className="mind-links" width={item.w} height={item.h} aria-hidden="true">
        {mindLinks(item.root, laid.boxes).map((link, index) => (
          <path key={index} d={mindCurve(link)} stroke={item.stroke} strokeWidth="1.6" fill="none" />
        ))}
      </svg>
      {laid.boxes.map((box) => {
        const node = findMindNode(item.root, box.id)
        const root = box.depth === 0
        const hidden = nodeId === box.id
        return (
          <div key={box.id}>
            <div
              className={`mind-node ${root ? 'root' : 'branch'} ${hidden ? 'hidden' : ''} ${node?.text.trim() ? '' : 'ghost'}`}
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                fontSize: item.fontSize,
                fontFamily: fontStack(item.fontFamily),
                background: root ? item.fill : '#FBF8F3',
                ...markStyle(node?.marks),
                color: node?.text.trim() ? (root ? ink : '#221E1A') : root && ink !== '#221E1A' ? 'rgba(247,244,238,0.62)' : 'rgba(34,30,26,0.38)',
                borderColor: item.stroke,
              }}
            >
              {mindLabel(node?.text ?? '', box.depth)}
            </div>
            {selected && canGrowMind(item.root, box.id) && (root ? (
              <>
                <button type="button" className="mind-add" style={{ left: box.x + box.w + 6, top: box.y + box.h / 2 - 8 }} aria-label="向右加分支" onPointerDown={stopMind} onDoubleClick={stopMind} onClick={() => grow(box.id, 'right')}>+</button>
                <button type="button" className="mind-add" style={{ left: box.x - 22, top: box.y + box.h / 2 - 8 }} aria-label="向左加分支" onPointerDown={stopMind} onDoubleClick={stopMind} onClick={() => grow(box.id, 'left')}>+</button>
              </>
            ) : (
              <button type="button" className="mind-add" style={box.side === 'left' ? { left: box.x - 22, top: box.y + box.h / 2 - 8 } : { left: box.x + box.w + 6, top: box.y + box.h / 2 - 8 }} aria-label="加分支" onPointerDown={stopMind} onDoubleClick={stopMind} onClick={() => grow(box.id)}>+</button>
            ))}
            {selected && !root && (
              <button type="button" className="mind-drop" style={{ left: box.x + box.w - 7, top: box.y - 7 }} aria-label="删除此支" onPointerDown={stopMind} onDoubleClick={stopMind} onClick={() => drop(box.id)}>×</button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function stopMind(event: { stopPropagation: () => void }) {
  event.stopPropagation()
}
