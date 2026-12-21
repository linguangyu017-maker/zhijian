const SHARE_RE = /^[a-z0-9]{8,32}$/i

export function sharedBoardId() {
  const id = new URLSearchParams(window.location.search).get('share')?.trim() ?? ''
  return SHARE_RE.test(id) ? id : ''
}

export type ShareMode = 'preview' | 'edit'

export type ShareLinks = {
  preview: string
  edit: string
}

export function sharedBoardMode(): ShareMode | null {
  const params = new URLSearchParams(window.location.search)
  if (!sharedBoardId()) return null
  return params.get('mode') === 'edit' ? 'edit' : params.get('mode') === 'preview' ? 'preview' : 'edit'
}

export function localShareLink(id: string, mode: ShareMode = 'preview') {
  const url = new URL(window.location.origin + window.location.pathname)
  url.searchParams.set('share', id)
  url.searchParams.set('fresh', '1')
  url.searchParams.set('mode', mode)
  return url.toString()
}

export async function publishShare(text: string): Promise<ShareLinks> {
  const response = await fetch('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: text,
  })
  const data = (await response.json()) as { id?: string; message?: string }
  if (!response.ok || !data.id || !SHARE_RE.test(data.id)) {
    throw new Error(data.message || '没有分享成功')
  }
  return {
    preview: localShareLink(data.id, 'preview'),
    edit: localShareLink(data.id, 'edit'),
  }
}

export async function readShare(id: string) {
  const response = await fetch(`/api/share/${id}`)
  const text = await response.text()
  if (!response.ok) {
    let message = '这个本地链接已经失效'
    try {
      const data = JSON.parse(text) as { message?: string }
      if (data.message) message = data.message
    } catch {
      /* 失效时用默认说明。 */
    }
    throw new Error(message)
  }
  return text
}
