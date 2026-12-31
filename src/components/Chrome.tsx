import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { COLOR_BOARD, clamp01, colorToHsv, hsvToHex, parseHex, sameColor } from '../color'
import type { Hsv } from '../color'
import { FigurePicker, LineTools } from './FlowTools'
import { SelectionMarks } from './TextMarks'
import { cellIndex, cellPreviewId, clearCellMedia, previewMedia } from '../cellMedia'
import { fullTracks } from '../cellSelection'
import type { TableAxis } from '../tableLayout'
import type { TableCell, TableItem } from '../types'
import { useBoard } from '../context'
import { addMindChild, canGrowMind, mindAnchor, mindParentId, refitMind, removeMindNode } from '../mind'
import { applyStyle, deleteTableTracks, editableField, paintTableCells, resizeTable, reverseArrow, tableCellFill, TABLE_MAX_COLS, TABLE_MAX_ROWS } from '../model'
import type { AlignX, AlignY, DistributeAxis, Item, ObjectAlign, StylePatch, Tool } from '../types'
import { BOARD_BACKGROUNDS, FONT_SIZES, PEN_STYLES, PEN_WIDTHS, TEXT_FONTS, fontIdOf, penLook } from '../types'
import type { FontId, PenStyle } from '../types'
import {
  AlignBottomIcon,
  AlignCenterIcon,
  AlignLeftIcon,
  AlignMiddleIcon,
  AlignRightIcon,
  AlignTopIcon,
  ArrowIcon,
  BackIcon,
  CopyIcon,
  DistributeHIcon,
  DistributeVIcon,
  EraserIcon,
  FitIcon,
  FrameIcon,
  FrontIcon,
  GroupIcon,
  HandIcon,
  LockIcon,
  MindIcon,
  PenIcon,
  RedoIcon,
  TableIcon,
  SelectIcon,
  StickyIcon,
  TextIcon,
  TrashIcon,
  UndoIcon,
  UngroupIcon,
  UnlockIcon,
} from './icons'

const TOOLS: { id: Tool; label: string; key: string; icon: ReactElement }[] = [
  { id: 'select', label: '选择', key: 'V', icon: <SelectIcon /> },
  { id: 'hand', label: '平移', key: 'H', icon: <HandIcon /> },
  { id: 'sticky', label: '便签', key: 'N', icon: <StickyIcon /> },
  { id: 'text', label: '文字', key: 'T', icon: <TextIcon /> },
  { id: 'table', label: '表格', key: 'B', icon: <TableIcon /> },
  { id: 'mind', label: '导图', key: 'M', icon: <MindIcon /> },
  { id: 'arrow', label: '连线', key: 'L', icon: <ArrowIcon /> },
  { id: 'pen', label: '画笔', key: 'P', icon: <PenIcon /> },
  { id: 'eraser', label: '橡皮', key: 'E', icon: <EraserIcon /> },
  { id: 'frame', label: '画框', key: 'F', icon: <FrameIcon /> },
  { id: 'trash', label: '垃圾桶', key: 'X', icon: <TrashIcon size={20} /> },
]

export function TopBar() {
  const board = useBoard()
  const [more, setMore] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const percent = Math.round(board.camera.zoom * 100)

  useEffect(() => {
    if (!confirmClear) return
    const timer = window.setTimeout(() => setConfirmClear(false), 2500)
    return () => window.clearTimeout(timer)
  }, [confirmClear])

  return (
    <header className="topbar">
      <div className="brand">
        <button type="button" className="seal" aria-label="回到主页" title="主页" onClick={() => board.openHome()}>
          纸
        </button>
        <button type="button" className="text-button home-back" aria-label="返回主页" title="返回主页" onClick={() => board.openHome()}>
          <span className="home-back-wide">返回主页</span>
          <span className="home-back-narrow">主页</span>
        </button>
        <strong>纸间</strong>
        <input
          className="name"
          aria-label="白板名称"
          value={board.name}
          readOnly={board.viewOnly}
          onChange={(event) => board.setName(event.target.value.slice(0, 40))}
          onBlur={() => void board.syncFileName()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        <div className="mode-switch" role="group" aria-label="模式">
          <button type="button" className={board.viewOnly ? 'on' : ''} aria-pressed={board.viewOnly} onClick={() => board.setViewOnly(true)}>
            预览
          </button>
          <button type="button" className={!board.viewOnly ? 'on' : ''} aria-pressed={!board.viewOnly} disabled={board.previewLocked} onClick={() => board.setViewOnly(false)}>
            编辑
          </button>
        </div>
        {board.fileLabel && (
          <span className="file-label" title={board.fileLabel}>
            {board.fileLabel}
          </span>
        )}
      </div>
      <div className="cluster">
        {!board.viewOnly && (
          <>
            <button type="button" className="icon-button" aria-label="撤销" disabled={!board.canUndo} onClick={board.undo}>
              <UndoIcon />
            </button>
            <button type="button" className="icon-button" aria-label="重做" disabled={!board.canRedo} onClick={board.redo}>
              <RedoIcon />
            </button>
            <span className="rule" />
          </>
        )}
        <button type="button" className="text-button" onClick={() => board.zoomBy(1 / 1.08)} aria-label="缩小">
          −
        </button>
        <button type="button" className="zoom" onClick={board.resetZoom} title="回到 100%  Ctrl+0">
          {percent}%
        </button>
        <button type="button" className="text-button" onClick={() => board.zoomBy(1.08)} aria-label="放大">
          +
        </button>
        <button type="button" className="icon-button" aria-label="适配画面" title="适配全部  Shift+1" onClick={board.fit}>
          <FitIcon />
        </button>
        <button type="button" className="text-button" aria-label="适配选中" title="适配选中  Shift+2" onClick={board.fitSelection} disabled={!board.selection.length}>
          选中
        </button>
      </div>
      <div className="cluster">
        {!board.viewOnly && (
          <>
            <button type="button" className="text-button" onClick={() => board.newBoard()}>
              新建
            </button>
            <button type="button" className="text-button" onClick={() => void board.openFile()}>
              打开
            </button>
            <button type="button" className="text-button" onClick={() => void board.saveFile()}>
              保存
              {board.dirty && <span className="dirty-dot" />}
            </button>
          </>
        )}
        <button type="button" className="text-button" onClick={() => void board.shareBoard()}>
          分享
        </button>
        {!board.viewOnly && (
          <button type="button" className={`notion-button ${board.notionOpen ? 'on' : ''}`} onClick={() => board.setNotionOpen(!board.notionOpen)}>
            Notion
          </button>
        )}
        <button type="button" className={`text-button ${more ? 'on' : ''}`} onClick={() => setMore((open) => !open)}>
          更多
        </button>
        {more && (
          <>
            <button type="button" className="scrim" aria-label="关闭菜单" onClick={() => setMore(false)} />
            <div className="menu more-menu">
              {!board.viewOnly && (
                <div className="board-colors" role="group" aria-label="背景">
                  <span>背景</span>
                  <div>
                    {BOARD_BACKGROUNDS.map((paper) => (
                      <button
                        key={paper.color}
                        type="button"
                        className={`swatch ${board.background === paper.color ? 'on' : ''}`}
                        style={{ background: paper.color }}
                        aria-label={paper.label}
                        aria-pressed={board.background === paper.color}
                        onClick={() => board.setBackground(paper.color)}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`dots-toggle ${board.dots ? 'on' : ''}`}
                    aria-pressed={board.dots}
                    onClick={() => board.setDots(!board.dots)}
                  >
                    点格
                  </button>
                </div>
              )}
              {!board.viewOnly && <button type="button" onClick={() => { board.newBoard(); setMore(false) }}>新建白板</button>}
              <button type="button" onClick={() => { void board.openNewWindow(); setMore(false) }}>新窗口</button>
              {!board.viewOnly && <button type="button" onClick={() => { void board.openFile(); setMore(false) }}>打开文件</button>}
              {!board.viewOnly && <button type="button" onClick={() => { void board.saveFile(); setMore(false) }}>保存</button>}
              {!board.viewOnly && <button type="button" onClick={() => { void board.saveFile(true); setMore(false) }}>另存为</button>}
              <button type="button" onClick={() => { void board.shareBoard(); setMore(false) }}>分享链接</button>
              <button type="button" onClick={() => { board.exportPng(); setMore(false) }}>导出图片</button>
              <button type="button" onClick={() => { board.setHelpOpen(true); setMore(false) }}>快捷键</button>
              {!board.viewOnly && <button type="button" onClick={() => { board.restoreSeed(); setMore(false) }}>放回示例</button>}
              {!board.viewOnly && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    if (!confirmClear) {
                      setConfirmClear(true)
                      return
                    }
                    board.clearBoard()
                    setConfirmClear(false)
                    setMore(false)
                  }}
                >
                  {confirmClear ? '确认清空' : '清空画板'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  )
}

export function PenBar() {
  const board = useBoard()
  if (board.tool !== 'pen') return null
  return (
    <div className="pen-bar" aria-label="画笔样式">
      <ColorControl label="画笔颜色" color={board.prefs.stroke} field="pen" />
      <span className="rule" />
      <PenStyles active={board.prefs.penStyle} color={board.prefs.stroke} onPick={(penStyle) => board.patchPrefs({ penStyle })} />
      <span className="rule" />
      <PenWidths active={board.prefs.penWidth} color={board.prefs.stroke} onPick={(penWidth) => board.patchPrefs({ penWidth })} />
    </div>
  )
}

function nearestWidth(value: number) {
  return PEN_WIDTHS.reduce((best, width) => (Math.abs(width - value) <= Math.abs(best - value) ? width : best))
}

export function ArrowBar() {
  const board = useBoard()
  if (board.tool !== 'arrow') return null
  return (
    <div className="pen-bar" aria-label="连线样式">
      <LineTools />
      <ColorControl label="连线颜色" color={board.prefs.stroke} field="pen" />
      <span className="rule" />
      <PenWidths active={nearestWidth(board.prefs.arrowWidth)} color={board.prefs.stroke} onPick={(arrowWidth) => board.patchPrefs({ arrowWidth })} />
    </div>
  )
}

function PenStyles({ active, color, onPick }: { active: PenStyle; color: string; onPick: (style: PenStyle) => void }) {
  return (
    <div className="pen-styles">
      {PEN_STYLES.map((style) => {
        const look = penLook(style.id, style.id === 'highlight' ? 7 : 3.2)
        return (
          <button
            key={style.id}
            type="button"
            className={`pen-style ${active === style.id ? 'on' : ''}`}
            aria-label={style.label}
            aria-pressed={active === style.id}
            title={style.label}
            onClick={() => onPick(style.id)}
          >
            <svg viewBox="0 0 28 16" aria-hidden="true">
              <path
                d="M3 11 C8 3, 12 13, 17 7 S24 4, 25 8"
                fill="none"
                stroke={color}
                strokeWidth={style.id === 'highlight' ? 7 : 3.2}
                strokeLinecap={look.cap}
                strokeLinejoin={look.join}
                strokeDasharray={look.dash || undefined}
                opacity={look.opacity}
              />
            </svg>
          </button>
        )
      })}
    </div>
  )
}

function PenWidths({ active, color, onPick }: { active: number; color: string; onPick: (width: number) => void }) {
  return (
    <div className="pen-widths">
      {PEN_WIDTHS.map((width) => (
        <button
          key={width}
          type="button"
          className={`pen-width ${active === width ? 'on' : ''}`}
          aria-label={width <= 1.6 ? '极细' : width <= 3 ? '细' : width <= 6 ? '中' : '粗'}
          aria-pressed={active === width}
          onClick={() => onPick(width)}
        >
          <span style={{ height: width, background: color }} />
        </button>
      ))}
    </div>
  )
}

export function Toolbar() {
  const board = useBoard()
  if (board.viewOnly) return null
  return (
    <aside className="tools" aria-label="工具">
      {TOOLS.map((tool) => (
        <span key={tool.id} className="tool-slot">
          {tool.id === 'sticky' || tool.id === 'trash' ? <span className="rule horizontal" /> : null}
          <button
            type="button"
            className={`tool ${board.tool === tool.id ? 'on' : ''}`}
            data-label={`${tool.label}  ${tool.key}`}
            aria-label={tool.label}
            aria-pressed={board.tool === tool.id}
            onClick={() => board.setTool(tool.id)}
          >
            {tool.icon}
          </button>
          {tool.id === 'text' && <FigurePicker />}
        </span>
      ))}
    </aside>
  )
}

function CellColor({ table }: { table: TableItem }) {
  const board = useBoard()
  const cells = board.selectedCells
  if (!cells.length) return null
  return (
    <ColorControl
      label="格子"
      color={tableCellFill(table, cellIndex(table, cells[0])) || table.fill}
      field="fill"
      allowEmpty
      onPick={(value, dragging) => {
        const next = board.itemsRef.current.map(item => item.id === table.id && item.type === 'table' && !item.locked
          ? paintTableCells(item, cells, value) : item)
        if (dragging) board.preview(next)
        else board.commit(next)
      }}
    />
  )
}

export function SelectionBar() {
  const board = useBoard()
  if (board.viewOnly || board.editingId && board.items.some(x=>x.id===board.editingId && 'text' in x) || board.tool==='arrow' || !board.selection.length) return null
  const selected = board.items.filter((item) => board.selection.includes(item.id))
  const primary = [...board.items].reverse().find((item) => board.selection.includes(item.id))
  if (!primary) return null
  const uniform = selected.every((item) => item.type === primary.type)
  const locked = selected.every((item) => item.locked)
  const grouped = selected.some((item) => item.groupId)
  const many = selected.length > 1
  if (!many && !locked && primary.type === 'table' && board.selectedCells.length > 1) {
    return (
      <div className="selection-bar" aria-label="单元格多选">
        <span className="cell-count" role="status">已选 {board.selectedCells.length} 格</span>
        <TrackDeletion table={primary} />
        <span className="rule" />
        <span>底色</span>
        <CellColor table={primary} />
        <SelectionMarks />
        <span className="rule" />
        <button className="text-button" title="复制为一张新表  Ctrl+C" onClick={board.copySelection}>复制</button>
        <button className="text-button" title="复制所选格子为图片  Ctrl+Shift+C" onClick={() => void board.copyImage()}>复制为图片</button>
        <button className="text-button" title="清空所选格子的文字和媒体，保留格式  Delete" onClick={board.clearSelectedCells}>清空内容</button>
        <button className="text-button" title="返回起始格  Esc" onClick={() => board.setEditingCell(board.editingCell)}>取消多选</button>
      </div>
    )
  }
  return (
    <div className="selection-bar">
      {!locked && primary.type === 'table' && !many && board.editingCell && (
        <CellMediaTools table={primary} cell={board.editingCell} />
      )}
      {!locked && primary.type === 'table' && !many && board.editingCell && (primary.rows === 1 || primary.cols === 1) &&
        <TrackDeletion table={primary} />}
      {uniform && !locked && primary.type === 'sticky' && <ColorControl label="便签颜色" color={primary.color} field="sticky" />}
      {uniform && !locked && (primary.type === 'rect' || primary.type === 'ellipse' || primary.type === 'diamond' || primary.type === 'table') && (
        <>
          <ColorControl label="填充" color={primary.fill} field="fill" allowEmpty />
          <ColorControl label="描边" color={primary.stroke} field="stroke" />
        </>
      )}
      {uniform && !locked && primary.type === 'table' && selected.length === 1 && board.editingCell && (
        <CellColor table={primary} />
      )}
      {uniform && !locked && primary.type === 'table' && selected.length === 1 && <TableExtent item={primary} />}
      {uniform && !locked && primary.type === 'mind' && selected.length === 1 && <MindBar item={primary} />}
      {uniform && !locked && primary.type === 'text' && <ColorControl label="文字颜色" color={primary.color} field="textColor" />}
      {uniform && !locked && (primary.type === 'arrow' || primary.type === 'path' || primary.type === 'frame') && (
        <ColorControl label="线条颜色" color={primary.type === 'frame' ? primary.color : primary.stroke} field="stroke" />
      )}
      {uniform && !locked && primary.type === 'path' && (
        <>
          <PenStyles active={primary.penStyle} color={primary.stroke} onPick={(penStyle) => board.styleSelection({ penStyle })} />
          <PenWidths active={primary.strokeWidth} color={primary.stroke} onPick={(strokeWidth) => board.styleSelection({ strokeWidth })} />
        </>
      )}
      {uniform && !locked && primary.type === 'arrow' && (
        <>
          <LineTools item={primary}/>
          <PenWidths active={nearestWidth(primary.strokeWidth)} color={primary.stroke} onPick={(strokeWidth) => board.styleSelection({ strokeWidth })} />
          <button
            type="button"
            className="text-button"
            aria-label="箭头反向"
            onClick={() => {
              board.commit(
                board.itemsRef.current.map((item) => (board.selectionRef.current.includes(item.id) && item.type === 'arrow' && !item.locked ? reverseArrow(item) : item)),
              )
            }}
          >
            反向
          </button>
        </>
      )}
      {uniform && !locked && hasTextBlock(primary) && (
        <>
          <span className="rule" />
          <FontPicker value={fontIdOf(primary.fontFamily)} />
          <FontSize size={primary.fontSize} />
          <SelectionMarks />
          {!many && <TextAlign item={primary} />}
        </>
      )}
      {primary.type === 'video' && selected.length === 1 && (
        <button type="button" className="text-button" aria-label="预览" onClick={() => board.setPreview(primary.id)}>
          预览
        </button>
      )}
      {primary.type === 'notion' && selected.length === 1 && (
        <>
          <button type="button" className="text-button" onClick={() => void board.refreshNotionSelection()}>
            从 Notion 更新
          </button>
          {primary.url && (
            <a className="text-button linkish" href={primary.url} target="_blank" rel="noreferrer">
              打开
            </a>
          )}
        </>
      )}
      <button className="text-button" title="复制为图片  Ctrl+Shift+C" onClick={()=>void board.copyImage()}>复制为图片</button>
      {many && !locked && <ObjectAlignBar count={selected.length} />}
      <span className="rule" />
      {many && (
        <button type="button" className="icon-button" aria-label="组合" title="组合  Ctrl+G" onClick={board.groupSelection}>
          <GroupIcon />
        </button>
      )}
      {grouped && (
        <button type="button" className="icon-button" aria-label="取消组合" title="取消组合  Ctrl+Shift+G" onClick={board.ungroupSelection}>
          <UngroupIcon />
        </button>
      )}
      <button type="button" className={`icon-button ${locked ? 'on' : ''}`} aria-label={locked ? '解锁' : '锁定'} title={locked ? '解锁  Ctrl+L' : '锁定  Ctrl+L'} onClick={board.toggleLock}>
        {locked ? <UnlockIcon /> : <LockIcon />}
      </button>
      <button type="button" className="icon-button" aria-label="复制一份" onClick={() => board.duplicateIds(board.selection)}>
        <CopyIcon />
      </button>
      <button type="button" className="icon-button" aria-label="放到最前" onClick={() => board.reorder(board.selection, 'front')}>
        <FrontIcon />
      </button>
      <button type="button" className="icon-button" aria-label="放到最后" onClick={() => board.reorder(board.selection, 'back')}>
        <BackIcon />
      </button>
      <button type="button" className="icon-button danger" aria-label="删除" title={primary.type === 'table' ? '删除整张表格' : '删除'} onClick={() => board.deleteIds(board.selection)}>
        <TrashIcon />
      </button>
    </div>
  )
}

function ObjectAlignBar({ count }: { count: number }) {
  const board = useBoard()
  const aligns: { id: ObjectAlign; label: string; icon: ReactElement }[] = [
    { id: 'left', label: '对象左对齐', icon: <AlignLeftIcon /> },
    { id: 'center', label: '对象水平居中', icon: <AlignCenterIcon /> },
    { id: 'right', label: '对象右对齐', icon: <AlignRightIcon /> },
    { id: 'top', label: '对象顶端对齐', icon: <AlignTopIcon /> },
    { id: 'middle', label: '对象垂直居中', icon: <AlignMiddleIcon /> },
    { id: 'bottom', label: '对象底端对齐', icon: <AlignBottomIcon /> },
  ]
  const spreads: { id: DistributeAxis; label: string; icon: ReactElement }[] = [
    { id: 'horizontal', label: '水平分布', icon: <DistributeHIcon /> },
    { id: 'vertical', label: '垂直分布', icon: <DistributeVIcon /> },
  ]
  return (
    <>
      <span className="rule" />
      {aligns.map((align) => (
        <button key={align.id} type="button" className="icon-button" aria-label={align.label} title={align.label} onClick={() => board.alignSelection(align.id)}>
          {align.icon}
        </button>
      ))}
      {count >= 3 &&
        spreads.map((spread) => (
          <button key={spread.id} type="button" className="icon-button" aria-label={spread.label} title={spread.label} onClick={() => board.distributeSelection(spread.id)}>
            {spread.icon}
          </button>
        ))}
    </>
  )
}

function FontPicker({ value }: { value: FontId }) {
  const board = useBoard()
  const current = TEXT_FONTS.find((font) => font.id === value) ?? TEXT_FONTS[0]
  return (
    <select
      className="font-pick"
      aria-label="字体"
      value={value}
      style={{ fontFamily: current.stack }}
      onMouseDown={(event) => event.stopPropagation()}
      onChange={(event) => board.styleSelection({ fontFamily: fontIdOf(event.target.value) })}
    >
      {TEXT_FONTS.map((font) => (
        <option key={font.id} value={font.id} style={{ fontFamily: font.stack }}>
          {font.label}
        </option>
      ))}
    </select>
  )
}

function FontSize({ size }: { size: number }) {
  const board = useBoard()
  const [draft, setDraft] = useState<string | null>(null)
  const apply = (next: number) => {
    const size = Math.min(200, Math.max(8, Math.round(next)))
    if (Number.isFinite(size)) board.styleSelection({ fontSize: size })
  }
  const step = (dir: 1 | -1) => {
    const typed = draft === null || draft === '' ? size : Number(draft)
    const current = Number.isFinite(typed) ? typed : size
    setDraft(null)
    if (dir > 0) apply(FONT_SIZES.find((n) => n > current) ?? current + 8)
    else apply([...FONT_SIZES].reverse().find((n) => n < current) ?? current - 4)
  }
  const commitDraft = () => {
    if (draft === null) return
    const next = Number(draft)
    setDraft(null)
    if (Number.isFinite(next)) apply(next)
  }
  return (
    <div className="font-size">
      <button type="button" aria-label="减小字号" onMouseDown={(event) => event.preventDefault()} onClick={() => step(-1)}>
        −
      </button>
      <input
        aria-label="字号"
        inputMode="numeric"
        value={draft ?? String(size)}
        onFocus={(event) => {
          setDraft(String(size))
          event.currentTarget.select()
        }}
        onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
        onBlur={(event) => {
          if (event.currentTarget.dataset.skip) {
            delete event.currentTarget.dataset.skip
            setDraft(null)
            return
          }
          commitDraft()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            event.currentTarget.dataset.skip = '1'
            setDraft(null)
            event.currentTarget.blur()
          }
        }}
        onPointerDown={(event) => event.stopPropagation()}
      />
      <button type="button" aria-label="增大字号" onMouseDown={(event) => event.preventDefault()} onClick={() => step(1)}>
        +
      </button>
    </div>
  )
}

function MindBar({ item }: { item: Extract<Item, { type: 'mind' }> }) {
  const board = useBoard()
  const nodeId = board.editingId === item.id ? board.editingNode ?? item.root.id : item.root.id
  const grow = () => {
    const current = board.itemsRef.current.find((entry) => entry.id === item.id && entry.type === 'mind')
    if (!current || current.type !== 'mind') return
    if (!canGrowMind(current.root, nodeId)) {
      board.toast('这张导图已经够密了')
      return
    }
    const added = addMindChild(current.root, nodeId)
    if (!added) return
    const next = refitMind({ ...current, root: added.root }, mindAnchor(current))
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id ? next : entry)))
    board.freshEdit.current = item.id
    board.setEditingNode(added.id)
    board.setEditingId(item.id)
  }
  const drop = () => {
    const current = board.itemsRef.current.find((entry) => entry.id === item.id && entry.type === 'mind')
    if (!current || current.type !== 'mind' || !board.editingNode || board.editingNode === current.root.id) return
    const parent = mindParentId(current.root, board.editingNode)
    const root = removeMindNode(current.root, board.editingNode)
    if (!root) return
    const next = refitMind({ ...current, root }, mindAnchor(current))
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id ? next : entry)))
    if (parent) {
      board.setEditingNode(parent)
      board.setEditingId(item.id)
    } else board.setEditingId(null)
  }
  return (
    <>
      <ColorControl label="中心" color={item.fill} field="fill" />
      <ColorControl label="线条" color={item.stroke} field="stroke" />
      <span className="rule" />
      <FontPicker value={fontIdOf(item.fontFamily)} />
      <FontSize size={item.fontSize} />
      <SelectionMarks />
      <button type="button" className="text-button" onClick={grow}>加分支</button>
      {board.editingNode && board.editingNode !== item.root.id && (
        <button type="button" className="text-button" onClick={drop}>删除此支</button>
      )}
    </>
  )
}

function CellMediaTools({ table, cell, close }: { table: TableItem; cell: TableCell; close?: () => void }) {
  const board = useBoard()
  const input = useRef<HTMLInputElement>(null)
  const index = cellIndex(table, cell)
  if (index < 0) return null
  const media = table.cellMedia[index]
  const remove = () => {
    board.commit(board.itemsRef.current.map(item => item.id === table.id && item.type === 'table' ? clearCellMedia(item, cell) : item))
    close?.()
  }
  return (
    <>
      <input
        type="file" hidden accept="image/*,video/*" multiple={!media} ref={input} aria-label="选择单元格媒体"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) void board.placeImages(files, undefined, { ...cell, tableId: table.id })
          close?.()
        }}
      />
      <button type="button" className="text-button cell-insert" onClick={() => input.current?.click()}
        title={media ? '只替换当前格子的媒体，保留文字' : '也可以拖入文件或粘贴图片，多选文件依次填入空格'}>
        {media ? '替换媒体' : '＋ 图片 / 视频'}
      </button>
      {media && <>
        <button type="button" className="text-button" onClick={() => { board.setPreview(cellPreviewId(table, index)); close?.() }}>
          {media.type === 'video' ? '播放视频' : '查看原图'}
        </button>
        {!close && <button type="button" className="text-button" onClick={() => board.setEditingId(table.id)}>编辑文字</button>}
        <button type="button" className="text-button danger" onClick={remove}>移除媒体</button>
      </>}
      {!close && <span className="rule" />}
    </>
  )
}

function TrackDeletion({ table, close }: { table: TableItem; close?: () => void }) {
  const board = useBoard()
  const cells = board.selectedCells
  const anchor = cells[0]
  if (!anchor || table.locked || board.viewOnly) return null

  function button(axis: TableAxis) {
    const name = axis === 'row' ? '行' : '列'
    const count = axis === 'row' ? table.rows : table.cols
    const indices = fullTracks(table, cells, axis)
    // A context click inside a single row or column also targets that track.
    if (close && !indices.length && cells.every(cell => cell[axis] === anchor[axis])) indices.push(anchor[axis])
    if (!indices.length || indices.length >= count) return null
    const label = indices.length === 1 ? `删除第 ${indices[0] + 1} ${name}` : `删除所选 ${indices.length} ${name}`
    const remove = () => {
      const next = deleteTableTracks(table, axis, indices)
      if (next === table) return
      board.setEditingId(null)
      board.commit(board.itemsRef.current.map(item => item.id === table.id ? next : item))
      const nearest = Math.min(...indices, count - indices.length - 1)
      board.setEditingCell({ ...anchor, [axis]: nearest })
      close?.()
    }
    return <button type="button" className={close ? 'danger' : 'text-button danger delete-track'}
      onClick={remove} title={label + '及其中的内容，可撤销'}>{label}</button>
  }
  return <>{button('row')}{button('col')}</>
}

function TableExtent({ item }: { item: Extract<Item, { type: 'table' }> }) {
  const board = useBoard()
  const set = (rows: number, cols: number) => {
    const next = resizeTable(item, rows, cols)
    board.commit(board.itemsRef.current.map((entry) => (entry.id === item.id && entry.type === 'table' ? next : entry)))
    const cell = board.editingCell
    if (cell && (cell.row >= next.rows || cell.col >= next.cols)) {
      board.setEditingCell({ row: Math.min(cell.row, next.rows - 1), col: Math.min(cell.col, next.cols - 1) })
    }
  }
  return (
    <>
      <span className="rule" />
      <div className="font-size">
        <button type="button" aria-label="减少一行" title="删除最后一行" disabled={item.rows <= 1} onClick={() => set(item.rows - 1, item.cols)}>
          −
        </button>
        <span className="table-count">{item.rows} 行</span>
        <button type="button" aria-label="增加一行" disabled={item.rows >= TABLE_MAX_ROWS} onClick={() => set(item.rows + 1, item.cols)}>
          +
        </button>
      </div>
      <div className="font-size">
        <button type="button" aria-label="减少一列" title="删除最后一列" disabled={item.cols <= 1} onClick={() => set(item.rows, item.cols - 1)}>
          −
        </button>
        <span className="table-count">{item.cols} 列</span>
        <button type="button" aria-label="增加一列" disabled={item.cols >= TABLE_MAX_COLS} onClick={() => set(item.rows, item.cols + 1)}>
          +
        </button>
      </div>
    </>
  )
}

function hasTextBlock(item: Item): item is Extract<Item, { fontSize: number; alignX: AlignX; alignY: AlignY }> {
  return item.type === 'sticky' || item.type === 'text' || item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond' || item.type === 'table'
}

function TextAlign({ item }: { item: Extract<Item, { alignX: AlignX; alignY: AlignY }> }) {
  const board = useBoard()
  const horizontal: { id: AlignX; label: string; icon: ReactElement }[] = [
    { id: 'left', label: '左对齐', icon: <AlignLeftIcon /> },
    { id: 'center', label: '水平居中', icon: <AlignCenterIcon /> },
    { id: 'right', label: '右对齐', icon: <AlignRightIcon /> },
  ]
  const vertical: { id: AlignY; label: string; icon: ReactElement }[] = [
    { id: 'top', label: '顶端对齐', icon: <AlignTopIcon /> },
    { id: 'middle', label: '垂直居中', icon: <AlignMiddleIcon /> },
    { id: 'bottom', label: '底端对齐', icon: <AlignBottomIcon /> },
  ]
  return (
    <>
      <span className="rule" />
      {horizontal.map((align) => (
        <button key={align.id} type="button" className={`icon-button ${item.alignX === align.id ? 'on' : ''}`} aria-label={align.label} aria-pressed={item.alignX === align.id} onClick={() => board.styleSelection({ alignX: align.id })}>
          {align.icon}
        </button>
      ))}
      <span className="rule" />
      {vertical.map((align) => (
        <button key={align.id} type="button" className={`icon-button ${item.alignY === align.id ? 'on' : ''}`} aria-label={align.label} aria-pressed={item.alignY === align.id} onClick={() => board.styleSelection({ alignY: align.id })}>
          {align.icon}
        </button>
      ))}
    </>
  )
}

function ColorControl({ label, color, field, allowEmpty = false, onPick }: { label: string; color: string; field: 'sticky' | 'fill' | 'textColor' | 'stroke' | 'pen'; allowEmpty?: boolean; onPick?: (value: string, dragging: boolean) => void }) {
  const board = useBoard()
  const [open, setOpen] = useState(false)
  const [hsv, setHsv] = useState<Hsv>(() => colorToHsv(color))
  const [hex, setHex] = useState(() => (color === 'transparent' ? '' : color.replace('#', '')))
  const [box, setBox] = useState({ left: 12, top: 88 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const own = useRef(Symbol('color'))
  const hsvRef = useRef(hsv)
  const liveRef = useRef(false)
  hsvRef.current = hsv

  useEffect(() => {
    const onOpen = (event: Event) => {
      if ((event as CustomEvent<symbol>).detail !== own.current) setOpen(false)
    }
    window.addEventListener('zhijian-color', onOpen)
    return () => window.removeEventListener('zhijian-color', onOpen)
  }, [])

  useEffect(() => {
    if (liveRef.current) return
    setHsv((prev) => {
      const next = colorToHsv(color)
      return next.s < 0.001 ? { ...next, h: prev.h } : next
    })
    setHex(color === 'transparent' ? '' : color.replace(/^#/, ''))
  }, [color])

  useEffect(() => {
    if (!open) return
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = 228
      const height = allowEmpty ? 404 : 368
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      const below = rect.bottom + 8
      const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 8) : below
      setBox({ left, top })
    }
    place()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('resize', place)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, allowEmpty])

  const patchOf = (value: string): StylePatch => {
    if (field === 'sticky') return { sticky: value }
    if (field === 'fill') return { fill: value }
    if (field === 'textColor') return { textColor: value }
    return { stroke: value }
  }

  const emit = (value: string, dragging: boolean) => {
    setHex(value === 'transparent' ? '' : value.replace(/^#/, ''))
    if (field === 'pen') {
      board.patchPrefs({ stroke: value })
      return
    }
    if (onPick) {
      if (dragging) {
        if (!liveRef.current) {
          board.beginGesture()
          liveRef.current = true
        }
        onPick(value, true)
        return
      }
      if (liveRef.current) {
        liveRef.current = false
        board.commitGesture()
      }
      onPick(value, false)
      return
    }
    const patch = patchOf(value)
    if (dragging) {
      if (!liveRef.current) {
        board.beginGesture()
        liveRef.current = true
      }
      board.preview(board.itemsRef.current.map((item) => (board.selectionRef.current.includes(item.id) ? applyStyle(item, patch) : item)))
      board.patchPrefs(patch)
      return
    }
    if (liveRef.current) {
      liveRef.current = false
      board.commitGesture()
    }
    board.styleSelection(patch)
  }

  const finish = () => {
    if (!liveRef.current) return
    liveRef.current = false
    board.commitGesture()
  }

  const paintHsv = (next: Hsv, dragging: boolean) => {
    hsvRef.current = next
    setHsv(next)
    emit(hsvToHex(next), dragging)
  }

  const paintBoard = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const s = clamp01((event.clientX - rect.left) / Math.max(1, rect.width))
    const v = clamp01(1 - (event.clientY - rect.top) / Math.max(1, rect.height))
    paintHsv({ h: hsvRef.current.h, s, v }, true)
  }

  const commitHex = (raw: string) => {
    const parsed = parseHex(raw)
    if (!parsed) {
      setHex(color === 'transparent' ? '' : color.replace(/^#/, ''))
      return
    }
    emit(parsed, false)
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`swatch ${open ? 'on' : ''} ${color === 'transparent' ? 'empty' : ''}`}
        style={{ background: color === 'transparent' ? undefined : color }}
        aria-label={label}
        aria-expanded={open}
        title="色版"
        onClick={() =>
          setOpen((value) => {
            const next = !value
            if (next) window.dispatchEvent(new CustomEvent('zhijian-color', { detail: own.current }))
            return next
          })
        }
      />
      {open &&
        createPortal(
          <>
            <button type="button" className="color-scrim" aria-label="关闭色版" onClick={() => setOpen(false)} />
            <div className="color-pop" style={{ left: box.left, top: box.top }} role="dialog" aria-label="色版">
              <h3>色版</h3>
              <div
                className="color-board"
                style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.currentTarget.setPointerCapture(event.pointerId)
                  paintBoard(event)
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                  paintBoard(event)
                }}
                onPointerUp={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
                  finish()
                }}
              >
                <span className="color-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: color === 'transparent' ? '#fff' : hsvToHex(hsv) }} />
              </div>
              <input
                className="color-hue"
                type="range"
                min={0}
                max={360}
                step={1}
                aria-label="色相"
                value={Math.round(hsv.h)}
                onChange={(event) => paintHsv({ ...hsvRef.current, h: Number(event.target.value) }, true)}
                onPointerUp={finish}
                onBlur={finish}
              />
              <label className="color-hex">
                <span>#</span>
                <input
                  aria-label="色值"
                  value={hex}
                  spellCheck={false}
                  onChange={(event) => setHex(event.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6))}
                  onBlur={(event) => commitHex(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                />
              </label>
              <div className="color-grid">
                {COLOR_BOARD.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`swatch ${sameColor(color, swatch) ? 'on' : ''}`}
                    style={{ background: swatch }}
                    aria-label={swatch}
                    onClick={() => emit(swatch, false)}
                  />
                ))}
                {allowEmpty && (
                  <button type="button" className={`swatch empty ${color === 'transparent' ? 'on' : ''}`} aria-label="透明" onClick={() => emit('transparent', false)} />
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  )
}

export function Menu() {
  const board = useBoard()
  if (!board.menu) return null
  const selected = board.items.filter((item) => board.selection.includes(item.id))
  const primary = selected[selected.length - 1]
  const locked = selected.length > 0 && selected.every((item) => item.locked)
  const grouped = selected.some((item) => item.groupId)
  const left = Math.min(board.menu.x, window.innerWidth - 196)
  const top = Math.max(0, Math.min(board.menu.y, window.innerHeight - (primary?.type === 'table' ? 500 : 420)))
  const close = () => board.setMenu(null)
  if (primary?.type === 'table' && selected.length === 1 && !locked && board.selectedCells.length > 1) {
    return (
      <>
        <button type="button" className="scrim" aria-label="关闭菜单" onClick={close} />
        <div className="menu" style={{ left, top: Math.max(0, Math.min(board.menu.y, window.innerHeight - 250)) }} role="menu">
          <button type="button" onClick={() => { board.copySelection(); close() }}>复制所选格子</button>
          <button type="button" onClick={() => { void board.copyImage(); close() }}>复制为图片</button>
          <button type="button" onClick={() => { board.setEditingCell(board.editingCell); close() }}>取消多选</button>
          <button type="button" className="danger" onClick={() => { board.clearSelectedCells(); close() }}>清空所选 {board.selectedCells.length} 格内容</button>
          <TrackDeletion table={primary} close={close} />
        </div>
      </>
    )
  }
  return (
    <>
      <button type="button" className="scrim" aria-label="关闭菜单" onClick={close} />
      <div className="menu" style={{ left, top }} role="menu">
        {primary?.type === 'table' && !locked && selected.length === 1 && board.editingCell && (
          <>
            <CellMediaTools table={primary} cell={board.editingCell} close={close} />
            <TrackDeletion table={primary} close={close} />
          </>
        )}
        {primary?.type === 'video' && selected.length === 1 && (
          <button type="button" onClick={() => { board.setPreview(primary.id); close() }}>
            预览
          </button>
        )}
        {primary && selected.length === 1 && editableField(primary) && !primary.locked && (
          <button type="button" onClick={() => { board.freshEdit.current = null; board.setEditingId(primary.id); close() }}>
            编辑
          </button>
        )}
        {primary?.type === 'notion' && primary.url && selected.length === 1 && (
          <a href={primary.url} target="_blank" rel="noreferrer" onClick={close}>
            在 Notion 打开
          </a>
        )}
        {primary?.type === 'notion' && selected.length === 1 && (
          <button type="button" onClick={() => { void board.refreshNotionSelection(); close() }}>
            从 Notion 更新
          </button>
        )}
        <button type="button" onClick={() => { board.copySelection(); close() }} disabled={!selected.length}>
          复制
        </button>
        <button type="button" onClick={() => { void board.copyImage(); close() }} disabled={!selected.length}>复制为图片</button>
        <button type="button" onClick={() => { board.paste(); close() }}>
          粘贴
        </button>
        <button type="button" onClick={() => { board.duplicateIds(board.selection); close() }} disabled={!selected.length}>
          再制一份
        </button>
        {selected.length > 1 && (
          <button type="button" onClick={() => { board.groupSelection(); close() }}>
            组合
          </button>
        )}
        {grouped && (
          <button type="button" onClick={() => { board.ungroupSelection(); close() }}>
            取消组合
          </button>
        )}
        <button type="button" onClick={() => { board.toggleLock(); close() }} disabled={!selected.length}>
          {locked ? '解锁' : '锁定'}
        </button>
        {selected.length > 1 && !locked && (
          <>
            <button type="button" onClick={() => { board.alignSelection('left'); close() }}>左对齐</button>
            <button type="button" onClick={() => { board.alignSelection('center'); close() }}>水平居中</button>
            <button type="button" onClick={() => { board.alignSelection('right'); close() }}>右对齐</button>
            <button type="button" onClick={() => { board.alignSelection('top'); close() }}>顶端对齐</button>
            <button type="button" onClick={() => { board.alignSelection('middle'); close() }}>垂直居中</button>
            <button type="button" onClick={() => { board.alignSelection('bottom'); close() }}>底端对齐</button>
          </>
        )}
        {selected.length >= 3 && !locked && (
          <>
            <button type="button" onClick={() => { board.distributeSelection('horizontal'); close() }}>水平分布</button>
            <button type="button" onClick={() => { board.distributeSelection('vertical'); close() }}>垂直分布</button>
          </>
        )}
        <button type="button" onClick={() => { board.fitSelection(); close() }} disabled={!selected.length}>
          适配选中
        </button>
        <button type="button" onClick={() => { board.reorder(board.selection, 'front'); close() }} disabled={!selected.length}>
          放到最前
        </button>
        <button type="button" onClick={() => { board.reorder(board.selection, 'back'); close() }} disabled={!selected.length}>
          放到最后
        </button>
        <button type="button" className="danger" onClick={() => { board.deleteIds(board.selection); close() }} disabled={!selected.length}>
          {primary?.type === 'table' && selected.length === 1 ? '删除整张表格' : '删除'}
        </button>
      </div>
    </>
  )
}

const SHORTCUTS: [string, string][] = [
  ['V', '选择'],
  ['H / 空格 / 中键', '平移'],
  ['N', '便签'],
  ['T', '文字'],
  ['R', '矩形'],
  ['O', '椭圆'],
  ['D', '菱形'],
  ['B', '表格'],
  ['M', '思维导图'],
  ['L', '连线，选中后可调粗细、箭头反向'],
  ['P', '画笔'],
  ['E', '橡皮'],
  ['F', '画框'],
  ['X', '垃圾桶'],
  ['滚轮', '平移'],
  ['Ctrl 滚轮', '指针处缩放'],
  ['Ctrl 0', '回到 100%'],
  ['Shift 1', '适配全部'],
  ['Shift 2', '适配选中'],
  ['双击', '编辑，表格点格子，导图点节点'],
  ['Shift + 点击 / 拖动 / 方向键', '在表格中连续选择单元格'],
  ['Ctrl + 点击', '逐个添加或取消单元格'],
  ['Tab / Enter', '表格换格；导图里 Tab 加子支，Enter 加同级'],
  ['Ctrl Z', '撤销'],
  ['Ctrl Shift Z', '重做'],
  ['Ctrl N', '新建白板'],
  ['左上角「纸」', '回到主页'],
  ['Ctrl O', '打开文件'],
  ['Ctrl S', '保存'],
  ['分享', '复制本地链接'],
  ['Ctrl Shift S', '另存为'],
  ['Ctrl C / V', '复制、粘贴到指针'],
  ['Ctrl Shift C', '复制选区为 PNG 图片'],
  ['Ctrl B / I / U', '切换加粗、斜体、下划线'],
  ['Ctrl D', '再制一份'],
  ['Alt 拖动', '拖出副本'],
  ['Ctrl G', '组合'],
  ['Ctrl Shift G', '取消组合'],
  ['Ctrl L', '锁定或解锁'],
  ['Delete', '删除'],
  ['Ctrl A', '全选'],
  ['Shift 点选', '加减选'],
  ['框选', '拖框多选'],
  ['[  /  ]', '图层前后'],
  ['方向键', '微调'],
  ['Shift 方向键', '大步微调'],
  ['Esc', '回到选择'],
]

export function ShareDialog() {
  const board = useBoard()
  if (!board.shareLinks) return null
  const copy = async (link: string, label: string) => {
    try {
      await navigator.clipboard.writeText(link)
      board.toast(`${label}已复制`)
    } catch {
      board.toast('没能复制，请手动选中链接')
    }
  }
  return (
    <div className="modal" onPointerDown={() => board.setShareLinks(null)}>
      <div className="sheet share-sheet" role="dialog" aria-labelledby="share-title" onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <h2 id="share-title">分享为本地链接</h2>
          <button type="button" onClick={() => board.setShareLinks(null)} aria-label="关闭">
            关闭
          </button>
        </header>
        <p className="sheet-lead">在这台电脑上打开这些链接。仅预览只能看，编辑链接可以改。纸间需要保持打开。</p>
        <label className="share-link">
          <span>仅预览</span>
          <input readOnly value={board.shareLinks.preview} aria-label="仅预览链接" onFocus={(event) => event.currentTarget.select()} />
        </label>
        <button type="button" className="share-copy" onClick={() => void copy(board.shareLinks?.preview || '', '仅预览链接')}>
          复制仅预览链接
        </button>
        <label className="share-link">
          <span>编辑模式</span>
          <input readOnly value={board.shareLinks.edit} aria-label="编辑链接" onFocus={(event) => event.currentTarget.select()} />
        </label>
        <button type="button" className="share-copy secondary" onClick={() => void copy(board.shareLinks?.edit || '', '编辑链接')}>
          复制编辑链接
        </button>
      </div>
    </div>
  )
}

export function HelpDialog() {
  const board = useBoard()
  return (
    <div className="modal" onPointerDown={() => board.setHelpOpen(false)}>
      <div className="sheet" role="dialog" aria-labelledby="help-title" onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <h2 id="help-title">快捷键</h2>
          <button type="button" onClick={() => board.setHelpOpen(false)} aria-label="关闭">
            关闭
          </button>
        </header>
        <p className="sheet-lead">画框会带着里面的东西一起走。连线吸在形状边上，形状一动，线也跟着动。拖动物件时会对齐附近的边和中线。</p>
        <ul>
          {SHORTCUTS.map(([key, label]) => (
            <li key={key}>
              <kbd>{key}</kbd>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export function VideoPreview() {
  const board = useBoard()
  const item = previewMedia(board.items, board.previewId)
  useEffect(() => {
    if (board.previewId && !item) board.setPreview(null)
  }, [board.previewId, board.setPreview, item])
  if (!item) return null
  return createPortal(
    <div className="video-preview" onPointerDown={() => board.setPreview(null)}>
      <div className="video-stage" role="dialog" aria-label={item.type === 'video' ? '视频预览' : '图片预览'} onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <strong>{item.name || '视频'}</strong>
          <button type="button" onClick={() => board.setPreview(null)} aria-label="关闭预览">
            关闭
          </button>
        </header>
        {item.type === 'video' ? <video src={item.src} poster={item.poster} controls autoPlay playsInline />
          : <img src={item.src} alt={item.name} />}
      </div>
    </div>,
    document.body,
  )
}
