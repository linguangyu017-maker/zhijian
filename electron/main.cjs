const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron')
const fs = require('fs/promises')
const path = require('path')
const crypto = require('crypto')
const { startServer } = require('./server.cjs')

const allowedFiles = new Set()
const windows = new Set()
const boots = new Map()
let distPort = null

function safeFileName(name) {
  const base = String(name || '未命名')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\.json$/i, '')
    .trim()
    .slice(0, 80)
  return `${base || '未命名'}.zhijian.json`
}

function aliveWindow(win) {
  return win && !win.isDestroyed() ? win : null
}

function parentWindow(event) {
  return aliveWindow(BrowserWindow.fromWebContents(event.sender))
}

ipcMain.handle('file:pick-save', async (event, suggestedName) => {
  const parent = parentWindow(event)
  const result = await dialog.showSaveDialog(parent ?? undefined, {
    title: '保存白板',
    defaultPath: safeFileName(suggestedName),
    filters: [{ name: '纸间白板', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePath) return null
  allowedFiles.add(result.filePath)
  return result.filePath
})

ipcMain.handle('file:pick-open', async (event) => {
  const parent = parentWindow(event)
  const result = await dialog.showOpenDialog(parent ?? undefined, {
    title: '打开白板',
    properties: ['openFile'],
    filters: [
      { name: '纸间白板', extensions: ['json'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  })
  if (result.canceled || !result.filePaths[0]) return null
  const filePath = result.filePaths[0]
  const text = await fs.readFile(filePath, 'utf8')
  if (text.length > 40_000_000) throw new Error('这个文件太大了')
  allowedFiles.add(filePath)
  return { path: filePath, text }
})

ipcMain.handle('file:read', async (_event, filePath, previewOnly = false) => {
  if (typeof filePath !== 'string' || !filePath) throw new Error('没有这个文件')
  const text = await fs.readFile(filePath, 'utf8')
  if (text.length > 40_000_000) throw new Error('这个文件太大了')
  if (!previewOnly) allowedFiles.add(filePath)
  return { path: filePath, text }
})

ipcMain.handle('file:write', async (_event, filePath, text) => {
  if (typeof filePath !== 'string' || !allowedFiles.has(filePath)) throw new Error('先选择要保存的位置')
  if (typeof text !== 'string' || text.length > 40_000_000) throw new Error('这张白板太大了，没能写下')
  await fs.writeFile(filePath, text, 'utf8')
})

ipcMain.handle('file:rename', async (_event, filePath, name) => {
  if (typeof filePath !== 'string' || !allowedFiles.has(filePath)) throw new Error('先打开要改名的文件')
  const next = path.join(path.dirname(filePath), safeFileName(name))
  if (path.resolve(next) === path.resolve(filePath)) return filePath
  let taken = false
  try {
    await fs.access(next)
    taken = true
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  if (taken) throw new Error('已经有同名文件了')
  await fs.rename(filePath, next)
  allowedFiles.delete(filePath)
  allowedFiles.add(next)
  return next
})

ipcMain.handle('app:new-window', async () => {
  if (!distPort) return false
  await createBoardWindow(distPort, true)
  return true
})

ipcMain.handle('app:open-board', async (_event, filePath) => {
  if (!distPort) return false
  if (typeof filePath !== 'string' || !allowedFiles.has(filePath)) throw new Error('先选择要打开的文件')
  const text = await fs.readFile(filePath, 'utf8')
  if (text.length > 40_000_000) throw new Error('这个文件太大了')
  await createBoardWindow(distPort, true, { path: filePath, text })
  return true
})

ipcMain.handle('app:open-board-text', async (_event, text) => {
  if (!distPort) return false
  if (typeof text !== 'string' || !text) throw new Error('没有这个文件')
  if (text.length > 40_000_000) throw new Error('这个文件太大了')
  await createBoardWindow(distPort, true, { path: null, text })
  return true
})

ipcMain.handle('app:finish-close', (event, ok) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win && typeof win.finishClose === 'function') win.finishClose(!!ok)
})

ipcMain.handle('app:take-boot', (event) => {
  const boot = boots.get(event.sender.id) || null
  boots.delete(event.sender.id)
  return boot
})

function newSessionId() {
  return crypto.randomBytes(8).toString('hex')
}

function showBoardWindow(win) {
  if (aliveWindow(win) && !win.isVisible()) win.show()
}

function makeBoardWindow(boot) {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: '纸间',
    backgroundColor: '#e4dfd4',
    autoHideMenuBar: true,
    show: false,
    paintWhenInitiallyHidden: true,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.removeMenu()
  windows.add(win)
  const contentsId = win.webContents.id
  if (boot) boots.set(contentsId, boot)
  win.on('page-title-updated', (event, title) => {
    event.preventDefault()
    if (!win.isDestroyed()) win.setTitle(title)
  })
  let allowClose = false
  let closeTimer = 0
  win.on('close', (event) => {
    if (allowClose || win.isDestroyed()) return
    event.preventDefault()
    if (win.webContents.isDestroyed()) return
    win.webContents.send('app:before-close')
    clearTimeout(closeTimer)
    closeTimer = setTimeout(() => {
      if (win.isDestroyed() || allowClose) return
      allowClose = true
      win.close()
    }, 8000)
  })
  win.on('closed', () => {
    clearTimeout(closeTimer)
    windows.delete(win)
    boots.delete(contentsId)
  })
  win.finishClose = (ok) => {
    clearTimeout(closeTimer)
    if (!ok || win.isDestroyed()) return
    allowClose = true
    win.close()
  }
  win.once('ready-to-show', () => {
    showBoardWindow(win)
  })
  showBoardWindow(win)
  return win
}

async function loadBoardWindow(win, port, fresh) {
  const sessionId = newSessionId()
  const query = fresh ? `?session=${sessionId}&fresh=1` : ''
  try {
    await win.loadURL(`http://127.0.0.1:${port}/${query}`)
  } catch (error) {
    if (!win.isDestroyed()) throw error
  }
  showBoardWindow(win)
  return win
}

async function createBoardWindow(port, fresh, boot) {
  const win = makeBoardWindow(boot)
  return loadBoardWindow(win, port, fresh)
}

let server = null

app.whenReady().then(openBoard).catch((error) => {
  dialog.showErrorBox('纸间', error instanceof Error ? error.message : '没有打开画板')
  app.quit()
})

app.on('window-all-closed', () => {
  server?.close()
  app.quit()
})

app.on('activate', async () => {
  const live = [...windows].some((win) => !win.isDestroyed())
  if (!live && distPort) await createBoardWindow(distPort, false)
})

async function openBoard() {
  app.setAppUserModelId('com.zhijian.board')
  Menu.setApplicationMenu(null)
  const distDir = path.join(__dirname, '..', 'dist')
  const startedPromise = startServer(distDir, path.join(app.getPath('userData'), 'shares'))
  const win = makeBoardWindow()
  try {
    const started = await startedPromise
    server = started.server
    distPort = started.port
    await loadBoardWindow(win, distPort, false)
  } catch (error) {
    if (aliveWindow(win)) win.destroy()
    throw error
  }
}
