const assert = require('node:assert/strict')
const path = require('node:path')
const { app, BrowserWindow, ipcMain } = require('electron')
const { startServer } = require('../electron/server.cjs')

const guide = 'C:/boards/引导.zhijian.json'
const reference = 'C:/boards/参考.zhijian.json'
const sameName = 'C:/other/参考.zhijian.json'
const session = 'oldsession01'
const paths = [guide, reference, sameName]
const data = new Map(paths.map((file, index) => [file, JSON.stringify({
  name: '参考',
  items: [{ id: 'note', type: 'sticky', x: 210, y: 180, w: 210, h: 160, text: 'document-' + index }],
  camera: { panX: 0, panY: 0, zoom: 1 },
})]))
const allowed = new Set()
const reads = []
const writes = []
const renames = []
let closed
let failWrite = false
ipcMain.handle('app:take-boot', () => null)
ipcMain.handle('app:finish-close', (_, ok) => { closed = ok })
ipcMain.handle('file:read', (_, file, preview) => {
  if (!data.has(file)) throw new Error('File missing')
  if (!preview) {
    allowed.add(file)
    reads.push(file)
  }
  return { path: file, text: data.get(file) }
})
ipcMain.handle('file:write', (_, file, text) => {
  writes.push(file)
  if (!allowed.has(file) || failWrite) throw new Error('先选择要保存的位置')
  data.set(file, text)
})
ipcMain.handle('file:rename', (_, file, title) => {
  renames.push([file, title])
  throw new Error('Unexpected rename')
})

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
app.whenReady().then(async () => {
  const { port } = await startServer(path.resolve(__dirname, '../dist'))
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      partition: 'recent-test', preload: path.resolve(__dirname, '../electron/preload.cjs'),
      contextIsolation: true, offscreen: true, backgroundThrottling: false,
    },
  })
  const c = win.webContents
  c.session.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_, cb) => cb({ cancel: true }))
  const run = code => c.executeJavaScript(code, true)
  const origin = 'http://127.0.0.1:' + port
  async function until(condition, message) {
    for (let i = 0; i < 100; i++) {
      if (await condition()) return
      await wait(30)
    }
    throw new Error(message)
  }
  async function close(ok) {
    closed = undefined
    c.send('app:before-close')
    await until(() => closed !== undefined, 'Close did not finish')
    assert.equal(closed, ok)
  }
  async function open(file, index) {
    await run(`[...document.querySelectorAll('.home-section:last-child .home-card-open')].find(el => el.title === ${JSON.stringify(file)}).click()`)
    await until(() => run("!document.querySelector('.home')"), 'Card did not open')
    assert.equal(reads.at(-1), file)
    assert.equal(await run("document.querySelector('.sticky .body').innerText"), 'document-' + index)
    assert.equal(await run("document.querySelector('.name').value"), index === 0 ? '引导' : '参考')
    assert.equal(await run("!!document.querySelector('.file-label')"), false)
  }
  async function home() {
    await run("document.querySelector('.home-back').click()")
    await until(() => run("!!document.querySelector('.home')"), 'Home did not open')
  }
  await win.loadURL(origin + '/?fresh=1')
  const legacy = paths.map((file, i) => ({
    path: file, id: 'path:' + path.win32.normalize(file).toLowerCase(), sessionId: session,
    name: '参考', itemCount: 1, updatedAt: 300 - i, favorite: i === 1,
  }))
  await run(`localStorage.setItem('zhijian.library.v1', ${JSON.stringify(JSON.stringify(legacy))});
    localStorage.setItem('zhijian.board.v1.${session}', ${JSON.stringify(data.get(reference))});
    localStorage.setItem('zhijian.lastSession','${session}')`)
  await win.loadURL(origin + '/')
  await until(() => run("document.querySelectorAll('.home-section:last-child .home-card-open img').length === 3"), 'Previews')
  assert.equal(allowed.size, 0)
  await close(true)
  assert.deepEqual(writes, [])
  for (const i of [0,1,2,0,1]) {
    await open(paths[i], i)
    await home()
    await close(true)
    assert.equal(await run("document.querySelector('.home-section:last-child .home-card-open').title"), paths[i])
  }
  assert.deepEqual(writes, [])
  assert.deepEqual(renames, [])
  const entries = await run("JSON.parse(localStorage.getItem('zhijian.library.v1'))")
  assert.equal(entries.length, 3)
  assert.equal(new Set(entries.map(entry => entry.sessionId)).size, 3)
  assert.equal(entries.find(entry => entry.path === reference).favorite, true)
  allowed.clear()
  await win.loadURL(origin + '/')
  await wait(300)
  await close(true)
  assert.deepEqual(writes, [])
  await run("document.querySelector('.home-continue').click()")
  await until(() => run("!document.querySelector('.home')"), 'Continue did not open')
  assert.ok(allowed.has(reference))
  await close(true)
  assert.deepEqual(writes, [])
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true}))")
  await wait(100)
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete'}))")
  await wait(100)
  failWrite = true
  await close(false)
  failWrite = false
  await close(true)
  assert.deepEqual(writes, [reference, reference])
  assert.deepEqual(renames, [])
  assert.equal(JSON.parse(data.get(guide)).items[0].text, 'document-0')
  assert.equal(JSON.parse(data.get(reference)).items.length, 0)
  const activeSession = entries.find(entry => entry.path === reference).sessionId
  await run(`localStorage.setItem('zhijian.board.v1.${activeSession}', ${JSON.stringify(data.get(sameName))})`)
  await win.loadURL(origin + '/')
  await until(() => run("!!document.querySelector('.home-continue')"), 'Recovery button')
  await run("document.querySelector('.home-continue').click()")
  await until(() => run("!document.querySelector('.home')"), 'Recovery copy')
  assert.equal(await run("document.querySelector('.sticky .body').innerText"), 'document-2')
  assert.notEqual(await run("new URLSearchParams(location.search).get('session')"), activeSession)
  await home()
  await close(true)
  assert.deepEqual(writes, [reference, reference])
  console.log('Passed legacy session collisions, same names, restart, home close, unchanged files, save failure, retry and recovery copy')
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
