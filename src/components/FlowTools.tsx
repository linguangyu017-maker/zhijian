import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { useBoard } from '../context'
import { figurePath } from '../flow'
import { figures, routes, marks, type ArrowItem, type Figure, type LineOptions } from '../types'

export function FigurePicker() {
  const board = useBoard()
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || ['r', 'o', 'd'].includes(e.key.toLowerCase())) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  function pick(tool: 'rect' | 'ellipse' | 'diamond', figure?: Figure) {
    board.patchPrefs({ figure })
    board.setTool(tool)
    setOpen(false)
  }
  return (
    <>
      <button
        ref={trigger}
        className={'tool ' + (open || ['rect', 'ellipse', 'diamond'].includes(board.tool) ? 'on' : '')}
        data-label="图形与流程图"
        aria-label="图形与流程图"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M6 2 L11 10 H1Z M14 3H22V10H14Z M2 14H11L9 21H0Z" />
          <circle cx="18" cy="17.5" r="4" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div ref={panel} className="figure-grid">
            {(
              [
                ['基础图形', 0, 5],
                ['流程图', 5, 12],
              ] as const
            ).map(([title, start, end]) => (
              <section key={title}>
                <h4>{title}</h4>
                {start === 0 && (
                  <>
                    <button aria-label="椭圆" title="椭圆  O" onClick={() => pick('ellipse')}>
                      <svg width="38" height="28"><ellipse cx="19" cy="14" rx="17" ry="12" fill="none" stroke="currentColor" strokeWidth="1.7" /></svg>
                      椭圆
                    </button>
                    <button aria-label="菱形" title="菱形  D" onClick={() => pick('diamond')}>
                      <svg width="38" height="28"><path d="M19 1 37 14 19 27 1 14Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
                      菱形
                    </button>
                  </>
                )}
                {(Object.keys(figures) as Figure[]).slice(start, end).map((figure) => (
                  <button
                    key={figure}
                    onClick={() => pick('rect', figure)}
                  >
                    <svg width="38" height="28" viewBox="-2 -2 40 30">
                      <path
                        d={figurePath(figure, 36, 26)}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {figures[figure]}
                  </button>
                ))}
              </section>
            ))}
            <small>矩形表示步骤，菱形表示判断。按 L 连接。</small>
          </div>,
          document.body,
        )}
    </>
  )
}

function Choice<T extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string
  options: Record<T, string>
  value: T
  change: (key: T) => void
}) {
  return (
    <label className="line-choice">
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => {
          change(e.target.value as T)
          e.target.blur()
        }}
      >
        {(Object.keys(options) as T[]).map((key) => (
          <option value={key} key={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </label>
  )
}
export function LineTools({ item }: { item?: ArrowItem }) {
  const board = useBoard()
  const style = item ?? board.prefs
  function change(patch: LineOptions & { label?: string }) {
    if (!item) return board.patchPrefs(patch)
    board.commit(
      board.itemsRef.current.map((x) =>
        x.type === 'arrow' && !x.locked && board.selectionRef.current.includes(x.id) ? { ...x, ...patch } : x,
      ),
    )
  }
  return (
    <>
      <Choice label="线型" options={routes} value={style.route ?? 'elbow'} change={(route) => change({ route })} />
      <Choice label="起点" options={marks} value={style.startMark ?? 'none'} change={(startMark) => change({ startMark })} />
      <Choice label="终点" options={marks} value={style.endMark ?? 'arrow'} change={(endMark) => change({ endMark })} />
      <button
        className={'text-button ' + (style.dashed ? 'on' : '')}
        aria-pressed={!!style.dashed}
        onClick={() => change({ dashed: !style.dashed })}
      >
        虚线
      </button>
      {item && board.selection.length === 1 && (
        <input
          key={item.id + ':' + item.label}
          className="line-label"
          aria-label="连线文字"
          placeholder="连线文字"
          maxLength={80}
          defaultValue={item.label}
          onBlur={(e) => {
            if (e.target.value !== (item.label ?? '')) change({ label: e.target.value })
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') e.currentTarget.value = item.label ?? ''
            if (['Escape', 'Enter'].includes(e.key)) e.currentTarget.blur()
          }}
        />
      )}
    </>
  )
}
