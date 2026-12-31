const { app, BrowserWindow } = require('electron')
const { startServer } = require('../electron/server.cjs')
const path = require('node:path')
const assert = require('node:assert/strict')

function fixture() {
  const items = []
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 100
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(100,100)
  let seed = 42
  for (let i = 0; i < 320; i++) {
    for (let k=0; k<pixels.data.length; k++) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
      pixels.data[k] = k%4===3 ? 255 : seed>>>24
    }
    ctx.putImageData(pixels,0,0)
    const src = canvas.toDataURL('image/jpeg',0.75)
    const box = { id: 'img'+i, x: i%20*115, y: Math.floor(i/20)*115, w: 100, h: 100, z:i }
    items.push(i%16===0 ? {...box, type:'video', poster:src, src:'data:video/webm;base64,AAAA'}
      : {...box, type:'image', src})
  }
  for(let i=0;i<500;i++) items.push({id:'s'+i,type:'sticky',x:2400+i%25*100,y:Math.floor(i/25)*100,w:90,h:90,text:'便签 '+i,z:400+i})
  const raw = JSON.stringify({name:'Pan',items,camera:{panX:0,panY:0,zoom:1}})
  localStorage.setItem('zhijian.board.v1.panbench',raw)
  return raw.length
}

async function drag(space) {
  const el = document.querySelector('.viewport')
  const world = document.querySelector('.world')
  const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const frame = ()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const pointer = (kind,x,y)=>el.dispatchEvent(new PointerEvent('pointer'+kind,{
    bubbles:true,cancelable:true,clientX:x,clientY:y,button:space?0:1,buttons:kind==='up'?0:space?1:4,pointerId:1,
  }))
  if(space) {
    window.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space'}))
    await wait(60)
  }
  let writes=0, thumbs=0, scans=0, worst=0, last=performance.now()
  const setter = Storage.prototype.setItem
  Storage.prototype.setItem=function(key,value) {
    if(key.startsWith('zhijian.board.v1.')) writes++
    return setter.call(this,key,value)
  }
  const images = document.querySelectorAll
  document.querySelectorAll=function(selector) {
    if(selector==='img') scans++
    return images.call(this,selector)
  }
  const encode=HTMLCanvasElement.prototype.toDataURL
  HTMLCanvasElement.prototype.toDataURL=function(...args) {
    if(this.width===320 && this.height===200) thumbs++
    return encode.apply(this,args)
  }
  let monitoring = true
  function observe() {
    const now=performance.now()
    worst=Math.max(worst,now-last)
    last=now
    if(monitoring) requestAnimationFrame(observe)
  }
  await frame()
  observe()
  const start=performance.now()
  pointer('down',800,400)
  pointer('move',790,401)
  while(!world.style.transform.startsWith('translate(-10px') && performance.now()-start<2000) await frame()
  const first=Math.round(performance.now()-start)
  for(let i=1;i<=35;i++) {
    await frame()
    for (let j=0; j<4; j++) pointer('move',790-i*8+j,401+i)
  }
  const during=Math.round(worst)
  worst=0
  await wait(330)
  pointer('up',513,436)
  if(space) window.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space'}))
  await wait(750)
  await frame()
  monitoring=false
  return {input:space?'space + drag':'middle button',first,during,after:Math.round(worst),writes,thumbs,scans,transform:world.style.transform}
}

app.whenReady().then(async()=>{
  const {port}=await startServer(path.resolve(__dirname,'../dist'))
  const w=new BrowserWindow({show:false,width:1360,height:860,webPreferences:{
    partition:'pan-test',offscreen:true,backgroundThrottling:false,
  }})
  const c=w.webContents
  c.session.webRequest.onBeforeRequest({urls:['https://*/*']},(_,cb)=>cb({cancel:true}))
  const run=async code=>{
    const result = await c.executeJavaScript('Promise.resolve().then(()=>'+code+').catch(e=>({error:e.message,stack:e.stack}))',true)
    if(result?.error) throw Error(result.error+' '+result.stack)
    return result
  }
  const url='http://127.0.0.1:'+port
  await w.loadURL(url+'/?fresh=1')
  for(const space of [false,true]) {
    await run("localStorage.removeItem('zhijian.view.v1.panbench')")
    console.log('Board characters:',await run('('+fixture.toString()+')()'))
    await w.loadURL(url+'/?session=panbench&fresh=1')
    await run('Promise.allSettled([...document.images].map(img=>img.decode())).then(()=>true)')
    await new Promise(resolve=>setTimeout(resolve,2200))
    assert.equal(await run("[...document.querySelectorAll('.world img')].filter(img=>img.complete && img.naturalWidth).length"),320)
    const result=await run('('+drag.toString()+')('+space+')')
    console.log(result)
    assert.equal(result.writes,0,'Panning should not rewrite the board')
    assert.equal(result.thumbs,0,'Panning should not redraw the thumbnail')
    assert.equal(result.scans,0,'Panning should not scan images')
    assert.match(result.transform,/translate\(-287px, 36px\)/)
  }
  await w.loadURL(url+'/?session=panbench&fresh=1')
  assert.match(await run("document.querySelector('.world').style.transform"),/translate\(-287px, 36px\)/)
  assert.equal(await run("document.querySelectorAll('.world > .item').length"),820)
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true}))")
  await new Promise(resolve=>setTimeout(resolve,100))
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete'}))")
  await new Promise(resolve=>setTimeout(resolve,500))
  const board=await run("JSON.parse(localStorage.getItem('zhijian.board.v1.panbench'))")
  assert.equal(board.items.length,0,'Edits should still be saved')
  assert.deepEqual(board.camera,{panX:-287,panY:36,zoom:1})
  assert.equal(await run("localStorage.getItem('zhijian.view.v1.panbench')"),null)
  console.log('Passed view restore and edit persistence')
  app.exit(0)
}).catch(err=>{console.error(err);app.exit(1)})
