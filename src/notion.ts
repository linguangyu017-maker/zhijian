import { itemBounds } from './geometry'
import { mindLabel } from './mind'
import type { Item, MindNode } from './types'

const BASE = '/api/notion/v1'

export const TOKEN_KEY = 'zhijian.notion.token'
export const PARENT_KEY = 'zhijian.notion.parent'

export function readStored(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function writeStored(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    /* 浏览器不允许写入时，连接只在这次打开里有效。 */
  }
}

export type NotionPage = {
  id: string
  title: string
  url: string
  icon: string
  object: 'page' | 'database'
}

export class NotionError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function notion(token: string, path: string, init?: RequestInit, version = '2022-06-28') {
  let response: Response
  try {
    response = await fetch(BASE + path, {
      ...init,
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': version,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    throw new NotionError(0, '连不上 Notion。请用本地运行的纸间打开这个页面。')
  }
  const data = (await response.json().catch(() => ({}))) as { message?: string; code?: string }
  if (!response.ok) {
    throw new NotionError(response.status, explain(response.status, data.code, data.message))
  }
  return data as Record<string, unknown>
}

function explain(status: number, code?: string, message?: string) {
  if (status === 401) return '密钥不对。到 Notion 的集成页面重新复制一次。'
  if (code === 'object_not_found' || status === 404) {
    return '这个页面还没分享给集成。在 Notion 里打开它，右上角 ··· → 连接，选中你的集成。'
  }
  if (status === 403) return '集成没有权限。创建集成时勾选读取、更新和插入内容。'
  return message || 'Notion 没有完成这次请求。'
}

function rich(value: unknown) {
  if (!Array.isArray(value)) return ''
  return value
    .map((part) => {
      if (!part || typeof part !== 'object') return ''
      const text = (part as { plain_text?: string }).plain_text
      return text ?? ''
    })
    .join('')
}

function iconOf(raw: unknown) {
  if (!raw || typeof raw !== 'object') return '📄'
  const icon = raw as { type?: string; emoji?: string }
  if (icon.type === 'emoji' && icon.emoji) return icon.emoji
  return '📄'
}

export function normalizePage(raw: unknown): NotionPage | null {
  if (!raw || typeof raw !== 'object') return null
  const page = raw as Record<string, unknown>
  if ((page.object !== 'page' && page.object !== 'database') || typeof page.id !== 'string') return null
  let title = ''
  if (page.object === 'database') title = rich(page.title)
  else if (page.properties && typeof page.properties === 'object') {
    for (const prop of Object.values(page.properties as Record<string, unknown>)) {
      if (prop && typeof prop === 'object' && (prop as { type?: string }).type === 'title') {
        title = rich((prop as { title?: unknown }).title)
        break
      }
    }
  }
  return {
    id: page.id,
    title: title || '无标题',
    url: typeof page.url === 'string' ? page.url : '',
    icon: iconOf(page.icon),
    object: page.object,
  }
}

export async function connectNotion(token: string) {
  const me = await notion(token, '/users/me')
  return typeof me.name === 'string' && me.name ? me.name : '未命名集成'
}

export async function searchNotion(token: string, query: string) {
  const data = await notion(token, '/search', {
    method: 'POST',
    body: JSON.stringify({
      query,
      sort: { direction: 'descending', timestamp: 'last_edited_time' },
      page_size: 15,
    }),
  })
  const results = Array.isArray(data.results) ? data.results : []
  return results.map(normalizePage).filter((page): page is NotionPage => !!page)
}

export async function pageExcerpt(token: string, pageId: string) {
  try {
    const data = await notion(token, `/blocks/${pageId}/children?page_size=8`)
    const results = Array.isArray(data.results) ? data.results : []
    const parts: string[] = []
    for (const block of results) {
      if (!block || typeof block !== 'object') continue
      const record = block as Record<string, unknown>
      const type = typeof record.type === 'string' ? record.type : ''
      const body = record[type]
      if (!body || typeof body !== 'object') continue
      const text = rich((body as { rich_text?: unknown }).rich_text)
      if (text) parts.push(text)
      if (parts.join(' ').length > 150) break
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 160)
  } catch {
    return ''
  }
}

export async function refreshNotionPage(token: string, pageId: string) {
  const raw = await notion(token, `/pages/${pageId}`)
  const page = normalizePage(raw)
  if (!page) throw new NotionError(404, '没有找到这个页面。')
  const excerpt = await pageExcerpt(token, pageId)
  return { ...page, excerpt }
}

export function parsePageId(input: string) {
  const cleaned = input.trim().split('?')[0]?.split('#')[0] ?? ''
  const match = cleaned.match(/[0-9a-fA-F]{32}/) || cleaned.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/)
  if (!match) return null
  const hex = match[0].replace(/-/g, '')
  if (hex.length !== 32) return null
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

type Block = Record<string, unknown>

function rt(content: string, link?: string) {
  const text = content.replace(/\s+$/g, '').slice(0, 1800) || '（空白）'
  return [{ type: 'text', text: { content: text, ...(link ? { link: { url: link } } : {}) } }]
}

function paragraph(content: string, link?: string): Block {
  return { object: 'block', type: 'paragraph', paragraph: { rich_text: rt(content, link) } }
}

function heading(level: 1 | 2, content: string): Block {
  const type = level === 1 ? 'heading_1' : 'heading_2'
  return { object: 'block', type, [type]: { rich_text: rt(content) } }
}

function callout(content: string): Block {
  return {
    object: 'block',
    type: 'callout',
    callout: {
      rich_text: rt(content),
      icon: { type: 'emoji', emoji: '📝' },
      color: 'yellow_background',
    },
  }
}

function mindBlock(node: MindNode, depth: number): Block | null {
  const text = node.text.trim()
  const nested: Block[] = []
  for (const child of node.children) {
    if (depth >= 1) nested.push(...flattenMind(child, ''))
    else {
      const block = mindBlock(child, depth + 1)
      if (block) nested.push(block)
    }
  }
  if (!text && !nested.length) return null
  const label = text || mindLabel('', depth)
  if (!nested.length) return bullet(label)
  return {
    object: 'block',
    type: 'bulleted_list_item',
    bulleted_list_item: { rich_text: rt(label), children: nested },
  }
}

function flattenMind(node: MindNode, mark: string): Block[] {
  const label = `${mark}${node.text.trim() || mindLabel('', 1)}`
  return [bullet(label), ...node.children.flatMap((child) => flattenMind(child, mark ? `${mark}· ` : '· '))]
}

function tableBlock(item: Extract<Item, { type: 'table' }>): Block | null {
  if (!item.cells.some((cell) => cell.trim()) && !item.cellMedia.some(Boolean)) return null
  const children = Array.from({ length: item.rows }, (_, row) => ({
    object: 'block',
    type: 'table_row',
    table_row: {
      cells: Array.from({ length: item.cols }, (_, col) => {
        const index = row * item.cols + col
        const media = item.cellMedia[index]
        const text = [item.cells[index]?.trim(), media?.name].filter(Boolean).join(' · ')
        return text ? rt(text) : []
      }),
    },
  }))
  return {
    object: 'block',
    type: 'table',
    table: { table_width: item.cols, has_column_header: true, has_row_header: false, children },
  }
}

function bullet(content: string): Block {
  return { object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rt(content) } }
}

const divider: Block = { object: 'block', type: 'divider', divider: {} }

function centerInside(item: Item, frame: Extract<Item, { type: 'frame' }>, items: Item[]) {
  const b = itemBounds(item, items)
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  return cx >= frame.x && cx <= frame.x + frame.w && cy >= frame.y && cy <= frame.y + frame.h
}

function blockFor(item: Item): Block | null {
  if (item.type === 'sticky') return item.text.trim() ? callout(item.text.trim()) : null
  if (item.type === 'text') return item.text.trim() ? paragraph(item.text.trim()) : null
  if (item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
    return item.text.trim() ? bullet(item.text.trim()) : null
  }
  if (item.type === 'table') return tableBlock(item)
  if (item.type === 'mind') return mindBlock(item.root, 0)
  if (item.type === 'notion') {
    const label = `${item.icon === '📄' ? '' : `${item.icon} `}${item.title}`.trim()
    return paragraph(label || item.title, item.url || undefined)
  }
  return null
}

export function boardToBlocks(name: string, items: Item[]) {
  const frames = items
    .filter((item): item is Extract<Item, { type: 'frame' }> => item.type === 'frame')
    .sort((a, b) => a.w * a.h - b.w * b.h)
  const assigned = new Map<string, Item[]>()
  const used = new Set<string>()
  const content = items.filter((item) => item.type !== 'frame' && item.type !== 'arrow' && item.type !== 'path')
  for (const item of content) {
    const frame = frames.find((candidate) => centerInside(item, candidate, items))
    if (!frame) continue
    used.add(item.id)
    const list = assigned.get(frame.id) ?? []
    list.push(item)
    assigned.set(frame.id, list)
  }
  const when = new Date().toLocaleString('zh-CN', { hour12: false })
  const blocks: Block[] = [
    heading(1, name || '未命名'),
    paragraph(`由纸间写回 · ${when}。画框会变成小节，便签会变成标注。`),
  ]
  const orderedFrames = [...frames].sort((a, b) => a.y - b.y || a.x - b.x)
  for (const frame of orderedFrames) {
    blocks.push(divider)
    blocks.push(heading(2, frame.title.trim() || '未命名画框'))
    const children = (assigned.get(frame.id) ?? []).sort((a, b) => a.y - b.y || a.x - b.x)
    let count = 0
    for (const child of children) {
      const block = blockFor(child)
      if (block) {
        blocks.push(block)
        count += 1
      }
    }
    if (!count) blocks.push(paragraph('这个画框里还没有文字。'))
  }
  const orphans = content
    .filter((item) => !used.has(item.id))
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const orphanBlocks = orphans.map(blockFor).filter((block): block is Block => !!block)
  if (orphanBlocks.length) {
    blocks.push(divider)
    blocks.push(heading(2, '画框之外'))
    blocks.push(...orphanBlocks)
  }
  const ink = items.filter((item) => item.type === 'arrow' || item.type === 'path').length
  if (ink) blocks.push(paragraph(`画板上另有 ${ink} 条连线或手绘，样子在上方的预览图里。`))
  if (blocks.length < 3 && !orphanBlocks.length && !orderedFrames.length) {
    blocks.push(paragraph('这张白板还是空的。'))
  }
  return blocks.slice(0, 400)
}

const UPLOAD_VERSION = '2026-03-11'

function previewBlock(uploadId: string): Block {
  return {
    object: 'block',
    type: 'image',
    image: {
      type: 'file_upload',
      file_upload: { id: uploadId },
      caption: rt('画板预览'),
    },
  }
}

async function uploadPreview(token: string, preview: Blob) {
  const filename = preview.type === 'image/jpeg' ? 'zhijian-preview.jpg' : 'zhijian-preview.png'
  const created = await notion(
    token,
    '/file_uploads',
    {
      method: 'POST',
      body: JSON.stringify({ mode: 'single_part', filename, content_type: preview.type || 'image/png' }),
    },
    UPLOAD_VERSION,
  )
  const id = typeof created.id === 'string' ? created.id : ''
  if (!id) throw new NotionError(500, 'Notion 没有接受这张预览图。')
  const form = new FormData()
  form.append('file', preview, filename)
  let response: Response
  try {
    response = await fetch(`${BASE}/file_uploads/${id}/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': UPLOAD_VERSION,
      },
      body: form,
      signal: AbortSignal.timeout(60000),
    })
  } catch {
    throw new NotionError(0, '预览图没有传上去。检查一下网络后再试。')
  }
  const data = (await response.json().catch(() => ({}))) as { message?: string; code?: string; status?: string }
  if (!response.ok) throw new NotionError(response.status, explain(response.status, data.code, data.message))
  if (data.status && data.status !== 'uploaded') throw new NotionError(500, 'Notion 还没收到这张预览图。')
  return id
}

export async function writeBoardToNotion(token: string, parentId: string, name: string, items: Item[], preview?: Blob | null) {
  const blocks = boardToBlocks(name, items)
  if (preview) {
    const uploadId = await uploadPreview(token, preview)
    blocks.splice(1, 0, previewBlock(uploadId))
  }
  const when = new Date().toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
  const title = `纸间 · ${name || '未命名'} · ${when}`
  const version = preview ? UPLOAD_VERSION : '2022-06-28'
  const created = await notion(token, '/pages', {
    method: 'POST',
    body: JSON.stringify({
      parent: { page_id: parentId },
      properties: { title: { title: [{ type: 'text', text: { content: title.slice(0, 180) } }] } },
      children: blocks.slice(0, 100),
    }),
  }, version)
  const page = normalizePage(created)
  if (!page) throw new NotionError(500, '页面创建了，但没有返回链接。')
  if (blocks.length > 100) {
    await notion(token, `/blocks/${page.id}/children`, {
      method: 'PATCH',
      body: JSON.stringify({ children: blocks.slice(100, 200) }),
    }, version)
    if (blocks.length > 200) {
      await notion(token, `/blocks/${page.id}/children`, {
        method: 'PATCH',
        body: JSON.stringify({ children: blocks.slice(200, 300) }),
      }, version)
    }
  }
  return page
}
