import { useEffect, useState } from 'react'
import { useBoard } from '../context'
import { renderBoardPreview } from '../paint'
import {
  connectNotion,
  NotionError,
  PARENT_KEY,
  parsePageId,
  readStored,
  searchNotion,
  TOKEN_KEY,
  writeBoardToNotion,
  writeStored,
} from '../notion'
import type { NotionPage } from '../notion'

export function NotionPanel() {
  const board = useBoard()
  const [token, setToken] = useState(() => readStored(TOKEN_KEY))
  const [parent, setParent] = useState(() => readStored(PARENT_KEY))
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [pages, setPages] = useState<NotionPage[]>([])
  const [searching, setSearching] = useState(false)
  const [writing, setWriting] = useState(false)
  const [resultUrl, setResultUrl] = useState('')
  const [showToken, setShowToken] = useState(false)

  const notionOpen = board.notionOpen
  const toast = board.toast

  useEffect(() => {
    if (!notionOpen) return
    const stored = readStored(TOKEN_KEY)
    if (!stored) return
    let stop = false
    connectNotion(stored).then(value => { if (!stop) setStatus(value) }).catch(() => { if (!stop) setStatus('') })
    return () => { stop = true }
  }, [notionOpen])

  useEffect(() => {
    if (!notionOpen || !readStored(TOKEN_KEY)) return
    let stop = false
    const timer = window.setTimeout(() => {
      setSearching(true)
      searchNotion(readStored(TOKEN_KEY), query)
        .then((found) => {
          if (!stop) setPages(found)
        })
        .catch((error: unknown) => {
          if (!stop) toast(error instanceof NotionError ? error.message : '没有搜到页面')
        })
        .finally(() => {
          if (!stop) setSearching(false)
        })
    }, 260)
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [notionOpen, query, toast])

  async function connect() {
    const next = token.trim()
    if (!next) {
      board.toast('先贴上集成密钥')
      return
    }
    try {
      const name = await connectNotion(next)
      writeStored(TOKEN_KEY, next)
      setStatus(name)
      const found = await searchNotion(next, '')
      setPages(found)
      setQuery('')
      board.toast(`已连接「${name}」`)
    } catch (error) {
      setStatus('')
      board.toast(error instanceof NotionError ? error.message : '没有连上')
    }
  }

  function disconnect() {
    writeStored(TOKEN_KEY, '')
    setToken('')
    setStatus('')
    setPages([])
    board.toast('已断开 Notion')
  }

  async function writeBack() {
    const stored = readStored(TOKEN_KEY)
    if (!stored) {
      board.toast('先连接 Notion')
      return
    }
    const parentId = parsePageId(parent)
    if (!parentId) {
      board.toast('父页面需要一条 Notion 链接')
      return
    }
    setWriting(true)
    try {
      writeStored(PARENT_KEY, parent.trim())
      const preview = await renderBoardPreview(board.items, board.name, board.background, board.dots)
      const page = await writeBoardToNotion(stored, parentId, board.name, board.items, preview)
      setResultUrl(page.url)
      board.toast('已写回 Notion，页面顶部有画板预览')
    } catch (error) {
      board.toast(error instanceof NotionError ? error.message : '没有写回去')
    } finally {
      setWriting(false)
    }
  }

  return (
    <aside className={`panel ${board.notionOpen ? 'open' : ''}`} hidden={!board.notionOpen} aria-hidden={!board.notionOpen}>
      <header>
        <div>
          <h2>Notion</h2>
          <p>把页面拿进来，或把这张板送回去。</p>
        </div>
        <button type="button" onClick={() => board.setNotionOpen(false)} aria-label="关闭">
          关闭
        </button>
      </header>

      <section>
        <h3>连接</h3>
        {!status && (
          <ol className="steps">
            <li>
              在{' '}
              <a href="https://www.notion.so/my-integrations" target="_blank" rel="noreferrer">
                Notion 集成
              </a>{' '}
              里创建一个内部集成，勾选读取、更新、插入内容。
            </li>
            <li>打开要用的页面，右上角 ··· → 连接，选中这个集成。父页面也要连上。</li>
            <li>把密钥贴到下面。密钥只留在这台浏览器里。</li>
          </ol>
        )}
        <label className="field">
          <span>集成密钥</span>
          <span className="token-row">
            <input
              type={showToken ? 'text' : 'password'}
              value={token}
              autoComplete="off"
              spellCheck={false}
              placeholder="ntn_ 或 secret_ 开头"
              onChange={(event) => setToken(event.target.value)}
            />
            <button type="button" onClick={() => setShowToken((shown) => !shown)}>
              {showToken ? '隐藏' : '显示'}
            </button>
          </span>
        </label>
        <div className="row">
          <button type="button" className="primary" onClick={() => void connect()}>
            {status ? '重新连接' : '连接'}
          </button>
          {status && (
            <button type="button" onClick={disconnect}>
              断开
            </button>
          )}
        </div>
        {status && <p className="status">已连接 · {status}</p>}
      </section>

      <section className="grow">
        <h3>放到画板上</h3>
        <input
          className="search"
          value={query}
          placeholder={status || readStored(TOKEN_KEY) ? '搜索页面或数据库' : '连接之后才能搜索'}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="results">
          {searching && <p className="muted">正在找…</p>}
          {!searching && status && !pages.length && <p className="muted">没有找到。确认页面已经连接这个集成。</p>}
          {pages.map((page) => (
            <article
              key={page.id}
              className="result"
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('application/x-zhijian-notion', JSON.stringify(page))
                event.dataTransfer.setData('text/plain', page.title)
                event.dataTransfer.effectAllowed = 'copy'
              }}
            >
              <span className="notion-icon">{page.icon}</span>
              <div>
                <strong>{page.title}</strong>
                <small>{page.object === 'database' ? '数据库' : '页面'} · 可拖进画板</small>
              </div>
              <button type="button" onClick={() => void board.acceptNotionPage(page)}>
                放入
              </button>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h3>写回 Notion</h3>
        <p className="muted">每次都会在父页面下新建一页。页面顶部是整张画板的预览图，下面是文字结构。已有的页面不会被覆盖。</p>
        <label className="field">
          <span>父页面链接</span>
          <input
            value={parent}
            placeholder="https://www.notion.so/…"
            onChange={(event) => setParent(event.target.value)}
          />
        </label>
        <button type="button" className="primary" disabled={writing} onClick={() => void writeBack()}>
          {writing ? '正在写回…' : '写回成新页面'}
        </button>
        {resultUrl && (
          <a className="result-link" href={resultUrl} target="_blank" rel="noreferrer">
            打开刚写回的页面
          </a>
        )}
      </section>
    </aside>
  )
}
