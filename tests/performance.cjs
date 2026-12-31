// Run with Electron after npm run build. Uses a memory-only session and synthetic data.
const { app, BrowserWindow } = require('electron')
const { startServer } = require('../electron/server.cjs')
const path = require('node:path')
const assert = require('node:assert/strict')

function fixture() {
  const items = Array.from({length: 500}, (_, i) => ({
    id: 's' + i, type: 'sticky', text: '便签 ' + i, z: i,
    x: 20 + (i % 25) * 130, y: 140 + Math.floor(i / 25) * 100, w: 120, h: 90,
  }))
  items.push({
    type: 'video', id: 'clip', name: 'sample', z: 501, x: 820, y: 130, w: 100, h: 100,
    src: 'data:video/webm;base64,' + 'A'.repeat(3000000),
    poster: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  })
  localStorage.setItem('zhijian.board.v1.benchmarks', JSON.stringify({
    name: 'Bench', items, camera: {panX: 0, panY: 0, zoom: 1}
  }))
  localStorage.setItem('zhijian.library.v1', JSON.stringify([{
    id: 'session:benchmarks', sessionId: 'benchmarks', name: 'Bench', itemCount: items.length,
    updatedAt: 1, thumb: '', path: null
  }]))
  localStorage.setItem('zhijian.library.thumb.session:benchmarks', items.at(-1).poster)
}

async function pan() {
  const el = document.querySelector('.viewport')
  const tick = () => new Promise(resolve => setTimeout(resolve, 0))
  const stringify = JSON.stringify
  let serializations = 0
  JSON.stringify = function(...args) {
    const s = stringify(...args)
    if (s?.length > 3000000) serializations++
    return s
  }
  const t = performance.now()
  try {
    for (let i = 0; i < 40; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {deltaX: 1, bubbles: true, cancelable: true}))
      for (let retries = 0; retries < 200; retries++) {
        if (document.querySelector('.world').style.transform.startsWith('translate(-' + (i + 1) + 'px')) break
        if (retries === 199) throw Error('Pan did not finish')
        await tick()
      }
    }
    return {pan40ms: Math.round(performance.now() - t), serializations}
  } finally { JSON.stringify = stringify }
}

app.whenReady().then(async () => {
  const { port } = await startServer(path.resolve(__dirname, '../dist'))
  const url = 'http://127.0.0.1:' + port
  const win = new BrowserWindow({show:false, width:1300, height:800,
    webPreferences:{partition:'bench', offscreen:true, backgroundThrottling:false}})
  const c = win.webContents
  c.session.webRequest.onBeforeRequest({urls:['https://*/*']}, (_,cb) => cb({cancel:true}))
  const run = code => c.executeJavaScript(code, true)
  await win.loadURL(url + '/?fresh=1')
  await run('(' + fixture.toString() + ')()')
  for (let i = 0; i < 3; i++) {
    await win.loadURL(url + '/?session=benchmarks&home=1')
    await run("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    const homeMs = await run('Math.round(performance.now())')
    const hiddenItems = await run("document.querySelectorAll('.world > .item').length")
    await run("document.querySelector('.home-continue').click()")
    await new Promise(resolve => setTimeout(resolve, 450))
    assert.equal(await run("document.querySelectorAll('.world > .item').length"),501)
    const result = await run('(' + pan.toString() + ')()')
    console.log({homeMs,hiddenItems,...result})
    assert.equal(hiddenItems, 0, 'Home should not mount canvas objects')
    assert.equal(result.serializations, 0, 'Panning should not serialize the board on every frame')
  }
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
