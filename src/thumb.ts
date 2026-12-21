import { loadBoard, parseBoard } from './model'
import { renderBoardThumb } from './paint'
import type { LibraryEntry } from './library'
import type { Item } from './types'

const THUMB_PREFIX = 'zhijian.library.thumb.'
const STORE_PREFIX = 'zhijian.library.file.'
const THUMB_LIMIT = 48_000

export function readThumb(id: string) {
  try {
    const raw = localStorage.getItem(THUMB_PREFIX + id)
    if (raw && raw.startsWith('data:image/') && raw.length <= THUMB_LIMIT) return raw
  } catch {
    /* 读不到缩略图时，卡片继续用背景色。 */
  }
  return ''
}

export function writeThumb(id: string, thumb: string) {
  try {
    if (!thumb) {
      localStorage.removeItem(THUMB_PREFIX + id)
      return
    }
    if (!thumb.startsWith('data:image/') || thumb.length > THUMB_LIMIT) return
    localStorage.setItem(THUMB_PREFIX + id, thumb)
  } catch {
    /* 空间不够时丢掉这张小图，不影响白板本身。 */
  }
}

export function forgetThumb(id: string) {
  try {
    localStorage.removeItem(THUMB_PREFIX + id)
  } catch {
    /* 清不掉缩略图时，列表里已经没有这一项。 */
  }
}

export async function captureLibraryThumb(id: string, items: Item[], background: string, dots = true) {
  try {
    const thumb = (await renderBoardThumb(items, background, dots)) ?? ''
    writeThumb(id, thumb)
    return thumb
  } catch {
    return readThumb(id)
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
  if (entry.stored) {
    const text = readStoredBoard(entry.id)
    const board = text ? parseBoard(text) : null
    if (board) return board
  }
  if (entry.sessionId) {
    const board = loadBoard(entry.sessionId, false)
    if (board) return board
  }
  if (entry.path && window.zhijian?.readPath) {
    try {
      const picked = await window.zhijian.readPath(entry.path)
      return parseBoard(picked.text)
    } catch {
      return null
    }
  }
  return null
}

export async function fillLibraryThumbs(entries: LibraryEntry[]) {
  let changed = false
  const next: LibraryEntry[] = []
  for (const entry of entries) {
    if (entry.thumb) {
      next.push(entry)
      continue
    }
    const board = await boardForEntry(entry)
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
