import { useEffect, useMemo, useState } from 'react'
import { formatWhen, searchLibrary, type LibraryEntry } from '../library'
import { fillLibraryThumbs } from '../thumb'

export function HomePage({
  entries,
  canContinue,
  continueName,
  onContinue,
  onCreate,
  onOpen,
  onOpenEntry,
  onToggleFavorite,
  onForget,
  onShare,
}: {
  entries: LibraryEntry[]
  canContinue: boolean
  continueName: string
  onContinue: () => void
  onCreate: () => void
  onOpen: () => void
  onOpenEntry: (entry: LibraryEntry) => void
  onToggleFavorite: (id: string) => void
  onForget: (id: string) => void
  onShare: (entry: LibraryEntry) => void
}) {
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(entries)
  // Keep relative times current while the page stays open, without reloading thumbnails.
  const [, setMinute] = useState(() => Math.floor(Date.now() / 60_000))
  useEffect(() => {
    const timer = window.setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    setShown(entries)
    let cancel = false
    void fillLibraryThumbs(entries, () => cancel).then((next) => {
      if (!cancel) setShown(next)
    })
    return () => {
      cancel = true
    }
  }, [entries])
  const matched = useMemo(() => searchLibrary(shown, query), [shown, query])
  const favorites = matched.filter((entry) => entry.favorite)
  const recent = matched
  const searching = query.trim().length > 0

  return (
    <div className="home">
      <div className="home-inner">
        <header className="home-hero">
          <div className="home-brand">
            <span className="seal">纸</span>
            <div>
              <strong>纸间</strong>
              <p>把想法铺在一张可以一直延伸的纸上。</p>
            </div>
          </div>
          <div className="home-actions">
            <button type="button" className="home-primary" onClick={onCreate}>
              新建白板
            </button>
            <button type="button" className="home-secondary" onClick={onOpen}>
              打开文件
            </button>
          </div>
        </header>

        <label className="home-search">
          <span>搜索</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索名称或内容"
            aria-label="搜索最近和收藏"
          />
        </label>

        {canContinue && !searching && (
          <button type="button" className="home-continue" onClick={onContinue}>
            <span>继续编辑</span>
            <strong>{continueName || '未命名'}</strong>
          </button>
        )}

        {searching ? (
            <LibrarySection title="搜索结果" empty="没有找到相关白板" entries={matched} onOpen={onOpenEntry} onToggleFavorite={onToggleFavorite} onForget={onForget} onShare={onShare} />
        ) : (
          <>
            <LibrarySection title="收藏" empty="还没有收藏。点卡片上的星标即可收藏。" entries={favorites} onOpen={onOpenEntry} onToggleFavorite={onToggleFavorite} onForget={onForget} onShare={onShare} />
            <LibrarySection title="最近" empty="还没有最近打开的白板。" entries={recent} hidePreview onOpen={onOpenEntry} onToggleFavorite={onToggleFavorite} onForget={onForget} onShare={onShare} />
          </>
        )}
      </div>
    </div>
  )
}

function LibrarySection({
  title,
  empty,
  entries,
  onOpen,
  onToggleFavorite,
  onForget,
  onShare,
  hidePreview = false,
}: {
  title: string
  empty: string
  entries: LibraryEntry[]
  onOpen: (entry: LibraryEntry) => void
  onToggleFavorite: (id: string) => void
  onForget: (id: string) => void
  onShare: (entry: LibraryEntry) => void
  hidePreview?: boolean
}) {
  return (
    <section className="home-section">
      <h2>{title}</h2>
      {entries.length === 0 ? (
        <p className="home-empty">{empty}</p>
      ) : (
        <div className="home-grid">
          {entries.map((entry) => (
            <article key={entry.id} className="home-card">
              <button type="button" className="home-card-open" title={entry.path ?? entry.name} onClick={() => onOpen(entry)}>
                <span className="home-swatch" style={{ background: entry.background }}>
                  {entry.thumb ? <img src={entry.thumb} loading="lazy" decoding="async" alt="" /> : null}
                </span>
                <strong>{entry.name}</strong>
                {entry.path && <span dir="rtl" style={{ textAlign: 'left', minWidth: 0 }}>{entry.path}</span>}
                {!hidePreview && <span>{entry.preview || `${entry.itemCount} 个对象`}</span>}
                <em>{formatWhen(entry.updatedAt)}</em>
              </button>
              <div className="home-card-tools">
                <button type="button" aria-label={entry.favorite ? '取消收藏' : '收藏'} aria-pressed={entry.favorite} onClick={() => onToggleFavorite(entry.id)}>
                  {entry.favorite ? '★' : '☆'}
                </button>
                <button type="button" aria-label="分享链接" onClick={() => onShare(entry)}>
                  分享
                </button>
                <button type="button" aria-label="从列表移除" onClick={() => onForget(entry.id)}>
                  移除
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
