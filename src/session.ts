const SESSION_RE = /^[a-z0-9-]{8,64}$/i
const LAST_SESSION = 'zhijian.lastSession'

function randomSession() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
}

function readLastSession() {
  try {
    const id = localStorage.getItem(LAST_SESSION) ?? ''
    return SESSION_RE.test(id) ? id : ''
  } catch {
    return ''
  }
}

function writeLastSession(id: string) {
  try {
    localStorage.setItem(LAST_SESSION, id)
  } catch {
    /* 记不住上次窗口时，下次会开一张新板。 */
  }
}

/** 主窗口沿用上次的 session；新窗口用自己的 session，避免多项目互相覆盖。 */
export function boardSessionId() {
  const params = new URLSearchParams(window.location.search)
  const fromUrl = params.get('session')?.trim()
  if (fromUrl && SESSION_RE.test(fromUrl)) return fromUrl
  const temporary = params.get('fresh') === '1' || !!params.get('share')
  const id = temporary ? randomSession() : readLastSession() || randomSession()
  if (!temporary) writeLastSession(id)
  params.set('session', id)
  const next = `${window.location.pathname}?${params}${window.location.hash}`
  window.history.replaceState(null, '', next)
  return id
}

export function isFreshBoard() {
  const params = new URLSearchParams(window.location.search)
  return params.get('fresh') === '1' || !!params.get('share')
}

export function adoptSession(id: string) {
  if (!SESSION_RE.test(id)) return
  const params = new URLSearchParams(window.location.search)
  params.set('session', id)
  window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`)
  if (params.get('fresh') !== '1') writeLastSession(id)
}

export function startsOnHome() {
  const params = new URLSearchParams(window.location.search)
  if (params.get('share')) return false
  if (params.get('home') === '1') return true
  return params.get('fresh') !== '1'
}
