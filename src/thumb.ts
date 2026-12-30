import { loadBoard, parseBoard } from './model'
import { renderBoardThumb } from './paint'
import type { LibraryEntry } from './library'
import type { Item } from './types'

export const THUMB_PREFIX = 'zhijian.library.thumb.'
// Previous disk thumbnails could have been rendered from another file's session.
function thumbKey(id: string) {
  return THUMB_PREFIX + (id.startsWith('path:') ? 'disk2.' : '') + id
}
const STORE_PREFIX = 'zhijian.library.file.'
const THUMB_LIMIT = 48_000

export function readThumb(id: string) {
  try {
    const raw = localStorage.getItem(thumbKey(id))
    if (raw && raw.startsWith('data:image/') && raw.length <= THUMB_LIMIT) return raw
  } catch {
    /* 读不到缩略图时，卡片继续用背景色。 */
  }
  return ''
}

export function writeThumb(id: string, thumb: string) {
  try {
    if (readThumb(id) === thumb) return
    if (!thumb) {
      localStorage.removeItem(thumbKey(id))
    } else {
      if (!thumb.startsWith('data:image/') || thumb.length > THUMB_LIMIT) return
      if (id.startsWith('path:')) localStorage.removeItem(THUMB_PREFIX + id)
      localStorage.setItem(thumbKey(id), thumb)
    }
    window.dispatchEvent(new Event('zhijian:library'))
  } catch {
    /* 空间不够时丢掉这张小图，不影响白板本身。 */
  }
}

export function forgetThumb(id: string) {
  pending.delete(id)
  try {
    localStorage.removeItem(THUMB_PREFIX + id)
    localStorage.removeItem(thumbKey(id))
  } catch {
    /* 清不掉缩略图时，列表里已经没有这一项。 */
  }
}

const pending = new Map<string, symbol>()

export async function captureLibraryThumb(id: string, items: Item[], background: string, dots = true) {
  const request = Symbol()
  pending.set(id, request)
  try {
    const thumb = (await renderBoardThumb(items, background, dots)) ?? ''
    if (pending.get(id) !== request) return readThumb(id)
    writeThumb(id, thumb)
    return thumb
  } catch {
    return readThumb(id)
  } finally {
    if (pending.get(id) === request) pending.delete(id)
  }
}

function readStoredBoard(id: string) {
  try {
    return localStorage.getItem(STORE_PREFIX + id)
  } catch {
    return null
  }
}

async function boardForEntry(entry: LibraryEntry) {
  if (entry.path) {
    try {
      const picked = await window.zhijian?.readPath(entry.path, true)
      return picked ? parseBoard(picked.text) : null
    } catch {
      return null
    }
  }
  if (entry.stored) {
    const text = readStoredBoard(entry.id)
    const board = text ? parseBoard(text) : null
    if (board) return board
  }
  if (entry.sessionId) {
    const board = loadBoard(entry.sessionId, false)
    if (board) return board
  }
  return null
}

export async function fillLibraryThumbs(entries: LibraryEntry[], cancelled: () => boolean) {
  let changed = false
  const next: LibraryEntry[] = []
  for (const entry of entries) {
    if (cancelled()) return entries
    if (entry.thumb || !entry.itemCount || pending.has(entry.id)) {
      next.push(entry)
      continue
    }
    const board = await boardForEntry(entry)
    if (cancelled()) return entries
    if (!board?.items.length) {
      next.push(entry)
      continue
    }
    const thumb = await captureLibraryThumb(entry.id, board.items, board.background || entry.background, board.dots)
    if (thumb) {
      changed = true
      next.push({ ...entry, thumb })
    } else next.push(entry)
  }
  return changed ? next : entries
}
