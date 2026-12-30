import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useBoard } from '../context'
import { writeEditable } from '../model'
import { expand, markButtons, markShortcut, pack, rebase, setMark, validLink } from '../rich'
import { MarkButtons } from './TextMarks'
import type { Format, ShapeItem, StickyItem, TextItem } from '../types'

type Block = TextItem | ShapeItem | StickyItem
function css(f: Format): CSSProperties {
  return {
    fontWeight: f.bold ? 750 : undefined,
    fontStyle: f.italic ? 'italic' : undefined,
    textDecoration: [f.underline || f.link ? 'underline' : '', f.strike ? 'line-through' : ''].join(' ').trim() || undefined,
    color: f.color || (f.link ? '#2563bb' : undefined),
    backgroundColor: f.highlight ? '#ffe782' : undefined,
  }
}
function pieces(item: Block) {
  const parts: { text: string; format: Format }[] = []
  let i = 0
  for (const r of item.runs ?? []) {
    if (i < r.start) parts.push({ text: item.text.slice(i, r.start), format: {} })
    parts.push({ text: item.text.slice(r.start, r.end), format: r.format })
    i = r.end
  }
  parts.push({ text: item.text.slice(i), format: {} })
  return parts.filter((p) => p.text)
}
export function RichText({ item }: { item: Block }) {
  return pieces(item).map(({ text, format }, i) =>
    format.link ? (
      <a
        key={i}
        style={{ ...css(format), pointerEvents: 'auto' }}
        href={format.link}
        target="_blank"
        rel="noopener noreferrer"
      >
        {text}
      </a>
    ) : (
      <span key={i} style={css(format)}>
        {text}
      </span>
    ),
  )
}

// Let the browser own the editing DOM during IME composition.
function render(el: HTMLDivElement, item: Block, start: number, end: number) {
  el.replaceChildren(
    ...pieces(item).map((p) => {
      const span = document.createElement('span')
      span.textContent = p.text
      Object.assign(span.style, css(p.format))
      return span
    }),
  )
  const pos = (index: number): [Node, number] => {
    for (const span of el.children) {
      const n = span.firstChild!
      if (index <= n.textContent!.length) return [n, index]
      index -= n.textContent!.length
    }
    return [el, el.childNodes.length]
  }
  window.getSelection()?.setBaseAndExtent(...pos(start), ...pos(end))
}
function offsets(el: HTMLDivElement): [number, number] {
  const sel = window.getSelection()
  if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return [0, 0]
  const r = sel.getRangeAt(0),
    prefix = r.cloneRange()
  prefix.selectNodeContents(el)
  prefix.setEnd(r.startContainer, r.startOffset)
  return [prefix.toString().length, prefix.toString().length + r.toString().length]
}
const buttons = [
  ['strike', 'S', '删除线'],
  ['highlight', '高亮', '高亮'],
] as const
export function RichEditor({ item, style }: { item: Block; style: CSSProperties }) {
  const board = useBoard(),
    ref = useRef<HTMLDivElement>(null)
  const saved = useRef([0, 0])
  const typing = useRef<Format | undefined>(item.emptyMarks)
  const composing = useRef(false)
  const [link, setLink] = useState<string | null>(null)
  const [active, setActive] = useState<Format>(item.emptyMarks ?? {})
  useLayoutEffect(() => {
    const el = ref.current!
    board.beginEdit()
    el.focus()
    render(el, item, board.freshEdit.current === item.id ? 0 : item.text.length, item.text.length)
    function track() {
      if (composing.current || !el.contains(window.getSelection()?.anchorNode ?? null)) return
      const [start, end] = offsets(el)
      if (start !== end || start !== saved.current[0]) typing.current = undefined
      saved.current = [start, end]
      const now = board.itemsRef.current.find((x) => x.id === item.id)
      if (!now || !('text' in now)) return
      const format = { ...now.runs?.find(r => r.start <= start && r.end >= end)?.format }
      if (start !== end) {
        const styles = expand(now.text, now.runs).slice(start, end)
        for (const [key] of markButtons) format[key] = styles.every(f => f[key])
      }
      setActive(typing.current ?? format)
    }
    document.addEventListener('selectionchange', track)
    return () => document.removeEventListener('selectionchange', track)
  }, [])
  const update = (text: string, runs: Block['runs']) => {
    const next = writeEditable({ ...item, runs, emptyMarks: undefined }, text) as Block
    board.preview(board.itemsRef.current.map((x) => (x.id === item.id ? next : x)))
    return next
  }
  function apply(key: keyof Format | 'clear', value?: string) {
    const el = ref.current!
    const [start, end] = document.activeElement === el ? offsets(el) : saved.current
    if (start === end) {
      if (key === 'bold' || key === 'italic' || key === 'underline') {
        typing.current = setMark(active, key, !active[key])
        saved.current = [start, end]
        setActive(typing.current)
        el.focus()
        return
      }
      board.toast('请先选中要设置格式的文字')
      el.focus()
      return
    }
    typing.current = undefined
    const styles = expand(item.text, item.runs)
    const enabled = key !== 'clear' && styles.slice(start, end).every((s) => s[key])
    for (let i = start; i < end; i++) {
      const f = { ...styles[i] }
      if (key === 'clear') styles[i] = {}
      else {
        if (key === 'link' || key === 'color') {
          if (value) f[key] = value
          else delete f[key]
        } else if (enabled) delete f[key]
        else f[key] = true
        styles[i] = f
      }
    }
    el.focus()
    render(el, update(item.text, pack(styles)), start, end)
    setActive(styles[start])
  }
  function finish() {
    board.commitEdit()
    board.setEditingId(null)
  }
  return (
    <>
      <div
        className="editor rich-container"
        style={{
          ...style,
          display: 'flex',
          flexDirection: 'column',
          justifyContent:
            item.alignY === 'middle' ? 'safe center' : item.alignY === 'bottom' ? 'safe flex-end' : 'flex-start',
        }}
      >
        <div
          ref={ref}
          className="rich-input"
          role="textbox"
          aria-label="编辑文字"
          contentEditable="plaintext-only"
          spellCheck={false}
          style={{ whiteSpace: item.type === 'text' ? 'pre' : 'pre-wrap' }}
          onPointerDown={(e) => e.stopPropagation()}
          onDrop={(e) => e.preventDefault()}
          onBlur={(e) => {
            if (link === null && !(e.relatedTarget as HTMLElement)?.closest?.('.rich-tools')) finish()
          }}
          onInput={(e) => {
            const el = e.currentTarget,
              text = el.innerText.slice(0, 4000)
            const [, end] = offsets(el)
            const next = update(text, rebase(item.text, text, item.runs, end, typing.current))
            if (!(e.nativeEvent as InputEvent).isComposing && (typing.current || el.innerText.length > 4000 || el.querySelector('br,div'))) {
              const cursor = Math.min(text.length, end + Math.max(0, text.length - (el.textContent?.length ?? 0)))
              typing.current = undefined
              render(el, next, cursor, cursor)
            }
          }}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={e => {
            composing.current = false
            const el = e.currentTarget
            const current = board.itemsRef.current.find(x => x.id === item.id)
            if (!current || !('text' in current) || (!typing.current && !current.runs)) return
            typing.current = undefined
            render(el, current, ...offsets(el))
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.nativeEvent.isComposing) return
            const mod = e.ctrlKey || e.metaKey
            if (e.key === 'Escape' || (mod && e.key === 'Enter')) {
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (mod) {
              const mark = markShortcut(e)
              if (mark) {
                e.preventDefault()
                apply(mark)
              }
              if (e.key.toLowerCase() === 's') {
                e.preventDefault()
                finish()
                void board.saveFile(e.shiftKey)
              }
            }
          }}
        />
      </div>
      {createPortal(
        <div
          className="rich-tools"
          onMouseDown={(e) => {
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {link === null ? (
            <>
              <MarkButtons pressed={key => !!active[key]} toggle={apply} />
              {buttons.map(([key, text, label]) => (
                <button
                  key={key}
                  title={label}
                  aria-label={label}
                  style={css({ [key]: true })}
                  aria-pressed={!!active[key]}
                  onClick={() => apply(key)}
                >
                  {text}
                </button>
              ))}
              {['#bd432c', '#2366ac', '#19815c', '#803aac'].map((color) => (
                <button
                  className="rich-color"
                  key={color}
                  title={'文字颜色 ' + color}
                  style={{ backgroundColor: color }}
                  onClick={() => apply('color', color)}
                />
              ))}
              <button
                onClick={() => {
                  saved.current = offsets(ref.current!)
                  if (saved.current[0] === saved.current[1]) return board.toast('请先选中文字')
                  setLink(active.link ?? '')
                }}
              >
                链接
              </button>
              <button onClick={() => apply('clear')}>清除格式</button>
              <button onClick={finish}>完成</button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const url = validLink(link)
                if (link && !url) {
                  board.toast('请输入 http 或 https 链接')
                  return
                }
                apply('link', url)
                setLink(null)
              }}
            >
              <input
                autoFocus
                placeholder="https://"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onBlur={(e) => {
                  if (!(e.relatedTarget as HTMLElement)?.closest?.('.rich-tools') && e.relatedTarget !== ref.current)
                    finish()
                }}
              />
              <button>{link ? '确认' : '移除链接'}</button>
              <button
                type="button"
                onClick={() => {
                  ref.current?.focus()
                  setLink(null)
                }}
              >
                取消
              </button>
            </form>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}
