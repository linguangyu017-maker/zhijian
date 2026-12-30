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
      "must($('.text-item span')?.style.fontStyle==='italic','italic');window.key=k=>window.dispatchEvent(new KeyboardEvent('keydown',{key:k,ctrlKey:true,shiftKey:k==='c',bubbles:true}));must($('.selection-bar [aria-label=加粗]')?.getAttribute('aria-pressed')==='false','mixed');btn('加粗')",
    )
    await doIt("window.spans=()=>Array.from(document.querySelectorAll('.text-item span'));must(spans().every(x=>x.style.fontWeight==='750'),'object bold');key('u')")
    await doIt("must(spans().every(x=>x.style.textDecoration==='underline'),'object underline');btn('斜体')")
    await doIt("must(spans().every(x=>x.style.fontStyle==='italic'),'object italic');key('z')")
    await doIt("must(spans()[0].style.fontStyle==='italic' && !spans()[1].style.fontStyle,'undo mixed');key('z')")
    await doIt("key('z')")
    await doIt("must(spans()[0].innerText==='Alpha' && !spans()[1].style.fontWeight,'restored runs');key('a')")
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
    await doIt("btn('文字')")
    await doIt('drag(680,640,680,640)')
    await doIt("btn('加粗')")
    await doIt("btn('斜体')")
    await doIt("btn('下划线')")
    await doIt("document.execCommand('insertText',false,'文字示例')")
    await doIt("const s=$('.rich-input span')?.style;must(s?.fontWeight==='750' && s.fontStyle==='italic' && s.textDecoration==='underline','format before typing');$('.rich-input').blur()")
    console.log('Text marks, selection, typing and undo passed')
    await doIt("btn('导图')")
    await doIt("drag(260,620,260,620)")
    await doIt("btn('加粗')")
    await doIt("btn('斜体')")
    await doIt("const el=$('textarea.editor');el.dispatchEvent(new KeyboardEvent('keydown',{key:'u',ctrlKey:true,bubbles:true}))")
    await doIt("must($('textarea.editor').style.textDecoration==='underline','mind editor');$('textarea.editor').blur()")
    await doIt("const root=$('.mind-node.root');must(root.style.fontWeight==='750' && root.style.fontStyle==='italic' && root.style.textDecoration==='underline' && !$('.mind-node.branch').style.fontStyle,'mind node marks')")
    console.log('Mind map node marks passed')
    for (const type of ['image/png', 'image/jpeg']) {
      await run(`(async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 96
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = 'red'
        ctx.fillRect(0, 0, 32, 32)
        const file = await new Promise(resolve => canvas.toBlob(resolve, '${type}'))
        const clipboardData = new DataTransfer()
        clipboardData.items.add(new File([file], 'test', {type:file.type}))
        window.dispatchEvent(new ClipboardEvent('paste', {clipboardData}))
      })()`)
      const count = type === 'image/png' ? 1 : 2
      for (let i = 0; i < 50 && !(await run(`document.querySelectorAll('.image-item').length === ${count}`)); i++) await wait(100)
      await doIt(`window.pngSize = 0; click('.selection-bar [title^="复制为图片"]')`)
      for (let i = 0; i < 50 && !(await run('!!window.pngSize')); i++) await wait(100)
      await run(`(() => {
        must(pngSize && png.width === 640 && png.height === 96, 'single image dimensions')
        const ctx = new OffscreenCanvas(640,96).getContext('2d')
        ctx.drawImage(png,0,0)
        must(ctx.getImageData(0,0,1,1).data[0] > 240, 'no padding')
        if ('${type}' === 'image/png') must(ctx.getImageData(639,95,1,1).data[3] === 0, 'preserve transparency')
      })()`)
      console.log(type, 'single image passed')
    }
    const home = new BrowserWindow({
      show: false,
      webPreferences: { offscreen: true, partition: 'testflow', backgroundThrottling: false },
    })
    await home.loadURL('http://127.0.0.1:' + port + '/?fresh=1&home=1')
    const recent = '.home-section:last-child .home-card:first-child'
    const checkHome = async (condition) => {
      for (let i = 0; i < 60; i++) {
        if (await home.webContents.executeJavaScript(`(() => {
          const card = document.querySelector('${recent}')
          return !!(${condition})
        })()`)) return
        await wait(50)
      }
      throw Error('Home did not refresh: ' + condition)
    }
    await doIt(`window.renameBoard = name => {
      const input = $('[aria-label="白板名称"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,name)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }; renameBoard('Refresh Test')`)
    await checkHome("card?.querySelector('strong').textContent === 'Refresh Test' && card.querySelector('img')?.naturalWidth")
    await doIt("renameBoard('Immediate');")
    await doIt("btn('返回主页')")
    await checkHome("card?.querySelector('strong').textContent === 'Immediate'")
    await doIt(`must($('${recent} strong').textContent === 'Immediate','return home');click('${recent} [aria-label="收藏"]')`)
    await checkHome("card?.querySelector('[aria-label=取消收藏]')")
    await doIt(`click('${recent} [aria-label="从列表移除"]')`)
    await checkHome('!card')
    console.log('Live recent boards, thumbnails, favorites and removal passed')
    app.exit(0)
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
