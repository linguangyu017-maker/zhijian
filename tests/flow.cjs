const { app, BrowserWindow } = require('electron')
const { startServer } = require('../electron/server.cjs')
const path = require('path'),
  fs = require('fs')
app
  .whenReady()
  .then(async () => {
    const { port } = await startServer(path.resolve(__dirname, '../dist'))
    const w = new BrowserWindow({
      width: 1320,
      height: 850,
      show: false,
      webPreferences: { offscreen: true, partition: 'testflow', backgroundThrottling: false },
    })
    const c = w.webContents
    c.session.webRequest.onBeforeRequest({ urls: ['https://*/*'] }, (_, cb) => cb({ cancel: true }))
    c.on('console-message', (_, level, msg) => {
      if (level >= 2) console.log(msg)
    })
    const run = (s) =>
      c.executeJavaScript(s, true).catch(async (e) => {
        console.log(
          s.slice(0, 110),
          await c.executeJavaScript(
            "document.activeElement.tagName+' '+document.querySelector('.ink')?.innerHTML.slice(-350)",
          ),
        )
        throw e
      })
    await w.loadURL('http://127.0.0.1:' + port + '/?fresh=1')
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const doIt = async (s) => {
      await run(s)
      await wait(100)
    }
    await wait(400)
    await doIt(
      `window.$=s=>document.querySelector(s);window.click=s=>{const el=$(s);if(!el)throw Error(s+' missing');el.click()};window.btn=s=>click('[aria-label="'+s+'"]');window.must=(test,name)=>{if(!test)throw Error(name)};window.ptr=(kind,x,y)=>$('.viewport').dispatchEvent(new PointerEvent('pointer'+kind,{bubbles:true,clientX:x,clientY:y,pointerId:1,button:0,buttons:kind==='up'?0:1}));window.drag=(x,y,x2,y2)=>{ptr('down',x,y);ptr('move',x2,y2);ptr('up',x2,y2)};window.change=(name,v)=>{let e=$('[aria-label="'+name+'"]');e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))};Object.defineProperty(navigator,'clipboard',{value:{write:async data=>{window.called=true;const blob=await data[0].getType('image/png').catch(e=>{window.err=String(e);throw e});window.png=await createImageBitmap(blob);window.pngSize=blob.size}}});$('.home-primary')?.click()`,
    )
    await doIt("btn('图形与流程图')")
    await doIt(
      "must(document.querySelectorAll('.figure-grid button').length===14 && !$('.tools [aria-label=菱形],.tools [aria-label=矩形],.tools [aria-label=椭圆]'),'figures');$('.figure-grid section:nth-child(2) button:nth-of-type(4)').click()",
    )
    await doIt('drag(250,260,430,370)')
    await doIt("must($('.shape svg path'),'database');btn('图形与流程图')")
    await doIt("btn('菱形')")
    await doIt('drag(720,370,910,510)')
    await doIt("btn('连线')")
    await doIt("change('线型','curve');change('起点','dot');change('终点','open')")
    await doIt('drag(421,315,730,440)')
    await doIt(
      "must($('.ink g path')?.getAttribute('d').split(' L ').length===49,'curve');let label=$('.line-label');label.focus();label.value='Flow';label.blur();label.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))",
    )
    await doIt("must($('.ink text')?.textContent==='Flow','label');btn('文字')")
    await doIt('drag(455,540,455,540)')
    await doIt(
      "must($('.rich-input'),'editor');document.execCommand('insertText',false,'Alpha Beta');const node=$('.rich-input').firstChild;getSelection().setBaseAndExtent(node,0,node,5);",
    )
    await doIt("btn('加粗')")
    await doIt("btn('斜体')")
    await doIt(
      "must($('.rich-input span')?.style.fontWeight==='750','bold');$('.rich-input').blur();$('.rich-input')?.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))",
    )
    await doIt(
      "must($('.text-item span')?.style.fontStyle==='italic','italic');window.key=k=>window.dispatchEvent(new KeyboardEvent('keydown',{key:k,ctrlKey:true,shiftKey:k==='c',bubbles:true}));key('a')",
    )
    await doIt("key('c')")
    for (let i = 0; i < 100 && !(await run('!!window.pngSize')); i++) await wait(100)
    await doIt('must(window.called && !window.err, "clipboard")')
    console.log(await run("must(window.pngSize>1000,'PNG');[png.width,png.height,pngSize,$('.text-item').innerText]"))
    await doIt("btn('图形与流程图')")
    await doIt("must($('.figure-grid') && $('.text-item span').innerText==='Alpha','panel and partial formatting')")
    await wait(500)
    console.log(
      await run(
        `(()=>{const panel=$('.figure-grid');const r=panel.querySelector('button').getBoundingClientRect();must(panel.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),'panel must be clickable');return r.toJSON()})()`,
      ),
    )
    if (process.env.CAPTURE_FLOW)
      fs.writeFileSync(
        path.join(__dirname, '../build/flow-panel.png'),
        (await c.capturePage()).resize({ width: 860 }).toPNG(),
      )
    for (const [key, shape] of [['r', 'rect'], ['o', 'ellipse'], ['d', 'diamond']]) {
      await doIt(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`)
      await doIt("drag(975,260,1090,350)")
      await doIt(`must($('.world > .item:last-child')?.classList.contains('${shape}'), 'shortcut ${key}')`)
    }
    console.log('R O D shortcuts passed')
    app.exit(0)
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
