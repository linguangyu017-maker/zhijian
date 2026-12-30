import type { Item } from './types'
import { boardBackground } from './types'
import { boardNameFromPath } from './files'
import { forgetThumb, readThumb, writeThumb, THUMB_PREFIX } from './thumb'

export type LibraryEntry = {
  id: string
  name: string
  path: string | null
  sessionId: string | null
  updatedAt: number
  favorite: boolean
  background: string
  preview: string
  itemCount: number
  stored: boolean
  thumb: string
}

const LIBRARY_KEY = 'zhijian.library.v1'
const STORE_PREFIX = 'zhijian.library.file.'
const STORE_LIMIT = 8_000_000
const RECENT_LIMIT = 30

export function watchLibrary(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LIBRARY_KEY || event.key.startsWith(THUMB_PREFIX)) refresh()
  }
  const onVisible = () => {
    if (!document.hidden) refresh()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('zhijian:library', refresh)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('zhijian:library', refresh)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

function readAll(): LibraryEntry[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY)
    if (!raw) return []
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    const entries = data.map(normalizeEntry).filter((entry): entry is LibraryEntry => !!entry)
    const collapsed = collapseLibrary(entries)
    if (collapsed.changed) {
      try {
        writeAll(collapsed.entries)
      } catch {
        /* 合并结果先用于展示，下次还能再写回去。 */
      }
    }
    return collapsed.entries
  } catch {
    return []
  }
}

function writeAll(entries: LibraryEntry[]) {
  const packed = entries.slice(0, 80).map((entry) => ({
    id: entry.id,
    name: entry.name,
    path: entry.path,
    sessionId: entry.sessionId,
    updatedAt: entry.updatedAt,
    favorite: entry.favorite,
    background: entry.background,
    preview: entry.preview,
    itemCount: entry.itemCount,
    stored: entry.stored,
  }))
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(packed))
  } catch {
    // Running out of space for a recent card must not block closing a saved file.
    return
  }
  window.dispatchEvent(new Event('zhijian:library'))
}

function normalizeEntry(raw: unknown): LibraryEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  if (typeof item.id !== 'string' || !item.id) return null
  return {
    id: item.id,
    name: typeof item.path === 'string' && item.path ? boardNameFromPath(item.path)
      : typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 40) : '未命名',
    path: typeof item.path === 'string' && item.path ? item.path : null,
    sessionId: typeof item.sessionId === 'string' && item.sessionId ? item.sessionId : null,
    updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0,
    favorite: item.favorite === true,
    background: boardBackground(item.background),
    preview: typeof item.preview === 'string' ? item.preview.slice(0, 240) : '',
    itemCount: typeof item.itemCount === 'number' ? item.itemCount : 0,
    stored: item.stored === true,
    thumb: readThumb(item.id),
  }
}

export function listLibrary() {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt)
}

export function boardPreview(items: Item[]) {
  const bits: string[] = []
  const push = (text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (clean) bits.push(clean)
  }
  for (const item of items) {
    if (item.type === 'sticky' || item.type === 'text' || item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') push(item.text)
    else if (item.type === 'frame') push(item.title)
    else if (item.type === 'notion') push(`${item.title} ${item.excerpt}`)
    else if (item.type === 'table') item.cells.forEach((text, index) => {
      push(text)
      push(item.cellMedia[index]?.name ?? '')
    })
    else if (item.type === 'mind') {
      const walk = (node: { text: string; children: { text: string; children: unknown[] }[] }) => {
        push(node.text)
        node.children.forEach((child) => walk(child as typeof node))
      }
      walk(item.root)
    }
    if (bits.join(' ').length > 220) break
  }
  return bits.join(' · ').slice(0, 240)
}

export function normalizeLibraryPath(path: string) {
  return path.trim().replace(/\//g, '\\').replace(/\\+$/g, '').toLowerCase()
}

export function libraryPathId(path: string) {
  return `path:${normalizeLibraryPath(path)}`
}

// Older builds reused one window's session for several different disk files.
// Never pick a file from a session ID, or reuse a shared cache for a new file.
export function sessionForFile(path: string) {
  const entries = readAll()
  const entry = entries.find(item => item.id === libraryPathId(path))
  if (entry?.sessionId && !entries.some(other => other !== entry && other.sessionId === entry.sessionId)) {
    return entry.sessionId
  }
  return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
}

function entryId(path: string | null, sessionId: string | null) {
  if (path) return libraryPathId(path)
  if (sessionId) return `session:${sessionId}`
  return `local:${Date.now().toString(36)}`
}

function sameDiskFile(a: LibraryEntry, b: LibraryEntry) {
  return !!a.path && !!b.path && normalizeLibraryPath(a.path) === normalizeLibraryPath(b.path)
}

function moveEntryStorage(fromId: string, toId: string) {
  if (fromId === toId) return
  const thumb = readThumb(fromId)
  if (thumb && !readThumb(toId)) writeThumb(toId, thumb)
  try {
    const stored = localStorage.getItem(STORE_PREFIX + fromId)
    if (stored && !localStorage.getItem(STORE_PREFIX + toId)) localStorage.setItem(STORE_PREFIX + toId, stored)
    localStorage.removeItem(STORE_PREFIX + fromId)
  } catch {
    /* 旧记录清不掉时，列表仍只保留合并后的那一条。 */
  }
  forgetThumb(fromId)
}

function mergeEntries(keep: LibraryEntry, extra: LibraryEntry): LibraryEntry {
  const newer = extra.updatedAt >= keep.updatedAt ? extra : keep
  const older = newer === extra ? keep : extra
  const path = newer.path || older.path
  const sessionId = newer.sessionId || older.sessionId
  const id = entryId(path, sessionId)
  if (keep.id !== id) moveEntryStorage(keep.id, id)
  if (extra.id !== id) moveEntryStorage(extra.id, id)
  return {
    ...newer,
    id,
    path,
    sessionId,
    favorite: keep.favorite || extra.favorite,
    stored: keep.stored || extra.stored,
    thumb: newer.thumb || older.thumb || readThumb(id),
    updatedAt: Math.max(keep.updatedAt, extra.updatedAt),
  }
}

function collapseLibrary(entries: LibraryEntry[]) {
  const next: LibraryEntry[] = []
  let changed = false
  for (const raw of entries) {
    const id = raw.path || raw.sessionId ? entryId(raw.path, raw.sessionId) : raw.id
    const entry = raw.id === id ? raw : { ...raw, id, thumb: raw.thumb || readThumb(id) || readThumb(raw.id) }
    if (entry.id !== raw.id) {
      moveEntryStorage(raw.id, entry.id)
      changed = true
    }
    const index = next.findIndex((item) => item.id === entry.id || sameDiskFile(item, entry))
    if (index < 0) {
      next.push(entry)
      continue
    }
    next[index] = mergeEntries(next[index], entry)
    changed = true
  }
  return { entries: next, changed }
}

export function rememberBoard(input: {
  name: string
  path: string | null
  sessionId: string | null
  background: string
  items: Item[]
  text?: string
}) {
  const id = entryId(input.path, input.sessionId)
  const current = readAll()
  const previous = current.find((entry) => entry.id === id)
    ?? (input.path && input.sessionId ? current.find((entry) => entry.sessionId === input.sessionId && !entry.path) : undefined)
  let stored = previous?.stored ?? false
  if (!input.path && input.text) {
    if (input.text.length <= STORE_LIMIT) {
      try {
        localStorage.setItem(STORE_PREFIX + id, input.text)
        stored = true
      } catch {
        stored = false
      }
    }
  }
  const next: LibraryEntry = {
    id,
    name: input.path ? boardNameFromPath(input.path) : input.name.trim().slice(0, 40) || '未命名',
    path: input.path,
    sessionId: input.sessionId,
    updatedAt: Date.now(),
    favorite: previous?.favorite ?? false,
    background: boardBackground(input.background),
    preview: boardPreview(input.items),
    itemCount: input.items.length,
    stored,
    thumb: previous?.thumb || (previous ? readThumb(previous.id) : '') || '',
  }
  if (previous && previous.id !== id) moveEntryStorage(previous.id, id)
  const rest = current.filter((entry) => {
    if (entry.id === id || entry.id === previous?.id) return false
    if (input.path && sameDiskFile(entry, next)) return false
    if (input.path && input.sessionId && entry.sessionId === input.sessionId && !entry.path) return false
    return true
  })
  const favorites = rest.filter((entry) => entry.favorite)
  const recent = rest.filter((entry) => !entry.favorite).slice(0, RECENT_LIMIT - 1)
  writeAll([next, ...favorites, ...recent])
  return next
}

export function toggleFavorite(id: string) {
  const next = readAll().map((entry) => (entry.id === id ? { ...entry, favorite: !entry.favorite } : entry))
  writeAll(next)
  return next.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function forgetEntry(id: string) {
  const next = readAll().filter((entry) => entry.id !== id)
  writeAll(next)
  try {
    localStorage.removeItem(STORE_PREFIX + id)
  } catch {
    /* 清不掉缓存时，列表里已经没有这一项。 */
  }
  forgetThumb(id)
  return next.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function readStoredBoard(id: string) {
  try {
    return localStorage.getItem(STORE_PREFIX + id)
  } catch {
    return null
  }
}

export function searchLibrary(entries: LibraryEntry[], query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter((entry) => entry.name.toLowerCase().includes(q) || entry.preview.toLowerCase().includes(q) || (entry.path ?? '').toLowerCase().includes(q))
}

export function formatWhen(time: number) {
  if (!time) return ''
  const delta = Date.now() - time
  if (delta < 60_000) return '刚刚'
  if (delta < 3_600_000) return `${Math.max(1, Math.round(delta / 60_000))} 分钟前`
  const date = new Date(time)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return `今天 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`
}
