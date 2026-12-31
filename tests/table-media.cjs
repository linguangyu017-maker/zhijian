const { app, BrowserWindow } = require('electron')
const { startServer } = require('../electron/server.cjs')
const fs = require('fs')
const path = require('path')
const wait = ms => new Promise(r => setTimeout(r, ms))

async function scenario() {
  const $ = s => document.querySelector(s)
  const all = s => Array.from(document.querySelectorAll(s))
  const wait = ms => new Promise(r => setTimeout(r, ms))
  const until = async (test, label) => {
    for (let i = 0; i < 110; i++) {
      if (test()) return
      await wait(90)
    }
    throw new Error(label + ': ' + $('.toast')?.textContent)
  }
  const click = async label => {
    const button = all('button').find(el => el.getAttribute('aria-label') === label || el.textContent === label)
    if (!button) throw new Error('Button not found: '+label)
    button.click()
    await wait(70)
  }
  const drag = async (x,y,endX=x,endY=y,modifiers={}) => {
    for (const [type,clientX,clientY] of [['down',x,y],['move',endX,endY],['up',endX,endY]]) {
      $('.viewport').dispatchEvent(new PointerEvent('pointer'+type, {bubbles:true,clientX,clientY,pointerId:1,button:0,buttons:type==='up'?0:1,...modifiers}))
      await wait(30)
    }
  }
  const double = async (clientX,clientY) => {
    $('.viewport').dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX,clientY}))
    await wait(80)
  }
  const key = async (key,ctrlKey=false,shiftKey=false) => {
    window.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey,shiftKey,bubbles:true}))
    await wait(90)
  }
  const canvas=document.createElement('canvas')
  canvas.width=300
  canvas.height=180
  const ctx=canvas.getContext('2d')
  function draw(t,background,ink) {
    ctx.fillStyle=background
    ctx.fillRect(0,0,300,180)
    ctx.fillStyle=ink
    ctx.beginPath()
    ctx.arc(75+t,60,30,0,2*Math.PI)
    ctx.fill()
    ctx.fillStyle='#294446'
    ctx.beginPath()
    ctx.moveTo(0,165);ctx.lineTo(105,93);ctx.lineTo(150,120);ctx.lineTo(240,51);ctx.lineTo(300,110);ctx.lineTo(300,180);ctx.lineTo(0,180)
    ctx.fill()
  }
  draw(0,'#ffb68c','#fff5ba')
  const photo=new File([await new Promise(r=>canvas.toBlob(r))],'scene.png',{type:'image/png'})
  const stream=canvas.captureStream(12)
  const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'})
  const chunks=[]
  recorder.ondataavailable=e=>chunks.push(e.data)
  const done=new Promise(r=>recorder.onstop=r)
  recorder.start()
  for(let i=0;i<12;i++) {draw(i*5,'#97d1cf','#fffbea');await wait(85)}
  recorder.stop()
  await done
  stream.getTracks().forEach(track=>track.stop())
  const movie=new File(chunks,'motion.webm',{type:'video/webm'})
  const transfer=(...files)=>{
    const dt=new DataTransfer()
    for(const file of files) dt.items.add(file)
    return dt
  }
  const drop=(clientX,clientY,...files)=>$('.viewport').dispatchEvent(new DragEvent('drop',{clientX,clientY,dataTransfer:transfer(...files),bubbles:true,cancelable:true}))
  const media=i=>all('.table-cell')[i]?.querySelector('img')
  const typeText=async text=>{
    const el=$('textarea.editor')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,text)
    el.dispatchEvent(new Event('input',{bubbles:true}))
    await wait(70)
    el.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))
    await wait(70)
  }
  await click('表格')
  await drag(220,190,1090,610)
  await until(()=>all('.table-cell').length===9,'table')
  for (const [i,t] of ['画面','视频','说明'].entries()) {
    await double(350+i*290,260)
    await typeText(t)
  }
  drop(350,400,photo,movie)
  await until(()=>media(3)?.naturalWidth && media(4)?.naturalWidth,'file drop and video poster')
  await double(350,400)
  await until(()=>$('.video-stage img')?.naturalWidth===300,'photo preview')
  await click('关闭预览')
  await double(640,400)
  await until(()=>$('.video-stage video')?.videoWidth===300,'video playback')
  await key('Escape')
  await drag(940,400)
  window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer(photo),bubbles:true,cancelable:true}))
  await until(()=>media(5),'paste')
  await click('编辑文字')
  await typeText('日落 · 片段一')
  await click('加粗')
  await click('斜体')
  await key('u',true)
  const styled=i=>{
    const style=all('.table-cell')[i].lastElementChild.style
    return style.fontWeight==='750' && style.fontStyle==='italic' && style.textDecoration==='underline'
  }
  if(!styled(5) || styled(4)) throw Error('cell marks')
  await click('移除媒体')
  if(media(5)) throw Error('remove')
  await key('z',true)
  await until(()=>media(5) && all('.table-cell')[5].textContent.includes('日落'),'undo')
  await key('Delete')
  if (media(5) || !all('.table-cell')[5].textContent.includes('日落')) throw Error('Delete must preserve caption')
  await key('z',true)
  await until(()=>media(5),'undo Delete')
  drop(1180,716,photo)
  await until(()=>$('.image-item'),'free image')
  await drag(1180,716,345,548)
  await until(()=>media(6) && !$('.image-item'),'canvas to cell')
  const input=$('input[aria-label="选择单元格媒体"]')
  input.files=transfer(movie).files
  input.dispatchEvent(new Event('change',{bubbles:true}))
  await until(()=>media(6)?.alt==='motion.webm','replacement')
  await click('增加一列')
  await until(()=>media(4)?.alt==='scene.png' && media(5)?.alt==='motion.webm' && media(8)?.alt==='motion.webm','resize')
  await click('减少一列')
  let png
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{},write:async data=>{png=await createImageBitmap(await data[0].getType('image/png'))}}})
  await key('c',true,true)
  await until(()=>png,'selection png')
  const output=new OffscreenCanvas(png.width,png.height).getContext('2d')
  output.drawImage(png,0,0)
  const color=output.getImageData(64+290,64+420,1,1).data
  if(color[0]!==255 || color[1]!==182 || color[2]!==140) throw Error('missing image in PNG '+color)
  const poster=output.getImageData(64+870+60,64+420-96,1,1).data
  if(poster[0]>175 || poster[1]<180 || poster[2]<180) throw Error('missing video poster in PNG '+poster)
  await drag(650,400)
  $('.viewport').dispatchEvent(new MouseEvent('contextmenu',{clientX:650,clientY:400,bubbles:true,cancelable:true}))
  await until(()=>$('.menu .cell-insert')?.textContent==='替换媒体','right-click media tools')
  await key('Escape')
  const box=i=>all('.table-cell')[i].getBoundingClientRect()
  await drag(510,380,420,380)
  await drag(360,330,360,290)
  if(box(0).width!==200 || box(0).height!==100 || box(4).width!==290 || box(4).height!==140) throw Error('drag dividers '+JSON.stringify(box(0)))
  await key('z',true)
  if(box(0).height!==140 || box(0).width!==200) throw Error('undo row drag')
  await key('z',true,true)
  if(box(0).height!==100) throw Error('redo row drag')
  const insert=async (name,x,y)=>{
    const button=document.elementFromPoint(x,y)?.closest('button')
    if(button?.dataset.label!==name) throw Error('missing insert button '+name+' at '+x+','+y)
    button.click()
    await wait(100)
  }
  await insert('插入列',420,177)
  await insert('插入行',207,290)
  if(!styled(11) || styled(5)) throw Error('cell marks after insertion')
  if(all('.table-cell').length!==16 || media(8)?.alt!=='scene.png' || media(10)?.alt!=='motion.webm' ||
    media(12)?.alt!=='motion.webm' || !all('.table-cell')[11].textContent.includes('日落')) throw Error('insert in middle')
  await key('z',true)
  if(all('.table-cell').length!==12 || !media(6)) throw Error('undo insertion')
  await key('z',true,true)
  await double(box(5).left+10,box(5).top+10)
  await click('下划线')
  if($('textarea.editor')?.style.textDecoration!=='underline') throw Error('editor marks')
  const editor=$('textarea.editor')?.getBoundingClientRect()
  if(!editor || Math.abs(editor.x-box(5).x)>1 || Math.abs(editor.y-box(5).y)>1 || Math.abs(editor.width-box(5).width)>2) throw Error('editor position')
  await typeText('新增内容')
  await double(box(10).left+50,box(10).top+50)
  await until(()=>$('.video-stage video')?.videoWidth===300,'video after insert')
  await key('Escape')
  png=null
  await key('c',true,true)
  await until(()=>png,'PNG after insert')
  const resized=new OffscreenCanvas(png.width,png.height).getContext('2d')
  resized.drawImage(png,0,0)
  const centerX=64+2*(box(5).left-box(0).left)+box(5).width
  const centerY=64+2*(box(5).top-box(0).top)+box(5).height
  const textPixels=resized.getImageData(centerX-50,centerY,100,26).data
  let underline=false
  for(let y=0;y<26;y++) {
    let ink=0
    for(let x=0;x<100;x++) if(textPixels[(y*100+x)*4]<160) ink++
    if(ink>90) underline=true
  }
  if(!underline) throw Error('missing underline in PNG')
  const pixel=resized.getImageData(64+200,64+2*(box(8).top-box(0).top+70),1,1).data
  if(pixel[0]!==255 || pixel[1]!==182 || pixel[2]!==140) throw Error('misaligned PNG '+pixel)
  const zoom=async deltaY=>{
    $('.viewport').dispatchEvent(new WheelEvent('wheel',{clientX:220,clientY:190,ctrlKey:true,deltaY,bubbles:true,cancelable:true}))
    await wait(120)
  }
  const amount=Math.log(1/0.15)/0.0016
  const pick=(i,mods={},end=i)=>drag(box(i).x+box(i).width/2,box(i).y+box(i).height/2,
    box(end).x+box(end).width/2,box(end).y+box(end).height/2,mods)
  const expectCells=(...indices)=>{
    const actual=all('.table-cell').flatMap((el,i)=>el.matches('.in-range,.on')?[i]:[])
    if(actual.join()!==indices.join()) throw Error('selection '+actual+' expected '+indices)
    if(indices.length>1 && $('.cell-count')?.textContent!=='已选 '+indices.length+' 格') throw Error('selection count')
  }
  const shift={shiftKey:true},ctrl={ctrlKey:true}
  await zoom(amount)
  if(Math.abs(box(0).width-30)>1) throw Error('zoom out')
  for(const [i,button] of all('.guide-row button').entries()) {
    const {left,top}=box((i+1)*4)
    if(document.elementFromPoint(left-13,top)!==button) throw Error('wrong row button at 15% '+i)
  }
  await pick(10)
  await pick(5,shift)
  expectCells(5,6,9,10)
  await key('ArrowRight',false,true)
  expectCells(6,10)
  await key('Escape')
  expectCells(10)
  await zoom(-amount)
  await pick(5)
  await pick(5,shift,10)
  expectCells(5,6,9,10)
  await pick(9,ctrl)
  await pick(3,ctrl)
  expectCells(3,5,6,10)
  if(box(0).left!==220 || box(0).top!==190) throw Error('moved during cell selection')
  await key('b',true)
  const bold=i=>all('.table-cell')[i].lastElementChild.style.fontWeight==='750'
  if(![3,5,6,10].every(bold) || bold(9)) throw Error('batch bold')
  await click('格子')
  await click('#D5E4C6')
  await click('关闭色版')
  const green=i=>all('.table-cell')[i].style.backgroundColor==='rgb(213, 228, 198)'
  if(![3,5,6,10].every(green) || green(9)) throw Error('batch fill')
  await key('Delete')
  if(media(10) || all('.table-cell')[5].textContent || !media(11) || !bold(5) || !green(5)) throw Error('clear selected cells')
  await key('z',true)
  if(!media(10) || !all('.table-cell')[5].textContent.includes('新增内容')) throw Error('undo clear cells')
  await key('z',true)
  if(green(5) || !bold(5)) throw Error('undo fill')
  await key('z',true)
  if(bold(3) || bold(5) || !styled(11)) throw Error('undo batch bold')
  expectCells(3,5,6,10)
  png=null
  await key('c',true,true)
  await until(()=>png,'copy cell selection as PNG')
  if(png.width!==1808 || png.height!==862) throw Error('unexpected selection PNG size '+png.width+' x '+png.height)
  await key('c',true)
  window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer(),bubbles:true,cancelable:true}))
  await until(()=>all('.table-item').length===2,'paste cell selection')
  const copied=Array.from(all('.table-item')[1].querySelectorAll('.table-cell'))
  if(copied.length!==9 || !copied[2].textContent.includes('说明') || !copied[3].textContent.includes('新增内容') ||
    !copied[7].querySelector('.cell-play') || copied[8].querySelector('img') || copied[1].textContent || copied[8].textContent)
    throw Error('pasted cell selection leaked unselected content')
  await key('z',true)
  await pick(5)
  expectCells(5)
  await key('Delete')
  if(all('.table-cell').length!==16 || all('.table-cell')[5].textContent) throw Error('single selected text cell delete')
  await key('z',true)
  $('.viewport').dispatchEvent(new PointerEvent('pointermove',{clientX:680,clientY:250,bubbles:true}))
  await until(()=>$('.table-guide.guide-col.hot'),'divider highlight')
  await pick(5)
  await pick(10,shift)
  await pick(3,ctrl)
  expectCells(3,5,6,9,10)
  $('.viewport').dispatchEvent(new MouseEvent('contextmenu',{clientX:box(6).left+10,clientY:box(6).top+10,bubbles:true,cancelable:true}))
  await until(()=>$('.menu')?.textContent.includes('清空所选 5 格内容'),'cell context menu')
  await key('Escape')
  expectCells(3,5,6,9,10)
  const header = async (axis, i, extend=false) => {
    const el=all('.header-'+axis)[i]
    const rect=el.getBoundingClientRect()
    if(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)!==el) throw Error('blocked header '+axis+i)
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:extend}))
    await wait(90)
    if(el.getAttribute('aria-pressed')!=='true') throw Error('missing header highlight')
  }
  await header('col',1)
  expectCells(1,5,9,13)
  await click('删除第 2 列')
  if(all('.table-cell').length!==12 || box(0).width!==200 || box(1).width!==290 ||
    media(7)?.alt!=='motion.webm' || !styled(8) || all('.table-cell').some(c=>c.textContent.includes('新增内容'))) throw Error('delete middle column')
  await header('row',1)
  expectCells(3,4,5)
  await click('删除第 2 行')
  if(all('.table-cell').length!==9 || box(0).height!==100 || box(3).height!==140 ||
    !media(3) || media(4)?.alt!=='motion.webm' || !styled(5) || !media(6)) throw Error('delete middle row')
  await key('z',true)
  await key('z',true)
  if(all('.table-cell').length!==16 || !all('.table-cell')[5].textContent.includes('新增内容')) throw Error('undo track deletion')
  await key('z',true,true)
  if(all('.table-cell').length!==12 || !styled(8)) throw Error('redo track deletion')
  await key('z',true)
  await header('row',1)
  await header('row',2,true)
  expectCells(4,5,6,7,8,9,10,11)
  await click('删除所选 2 行')
  if(all('.table-cell').length!==8 || media(4)?.alt!=='motion.webm') throw Error('delete selected rows')
  await key('z',true)
  await pick(5)
  $('.viewport').dispatchEvent(new MouseEvent('contextmenu',{clientX:box(10).left+20,clientY:box(10).top+20,bubbles:true,cancelable:true}))
  await until(()=>$('.menu')?.textContent.includes('删除第 3 行'),'target right-clicked cell')
  await click('删除第 3 列')
  if($('.menu') || all('.table-cell').length!==12 || !styled(8) || !all('.table-cell')[4].textContent.includes('新增内容')) throw Error('context delete column')
  await key('z',true)
  await header('col',2)
  expectCells(2,6,10,14)
  if($('.selection-bar .delete-track')?.textContent!=='删除第 3 列') throw Error('column toolbar')
  await wait(500)
  return [movie.size,png.width,png.height]
}

app.whenReady().then(async()=>{
  const {port}=await startServer(path.resolve(__dirname,'../dist'))
  const win=new BrowserWindow({width:1340,height:850,show:false,webPreferences:{offscreen:true,partition:'cell-test',backgroundThrottling:false}})
  const c=win.webContents
  c.session.webRequest.onBeforeRequest({urls:['https://*/*']},(_,cb)=>cb({cancel:true}))
  c.on('console-message',(_,level,msg)=>{if(level>=3)console.log(msg)})
  await win.loadURL('http://127.0.0.1:'+port+'/?fresh=1')
  await wait(300)
  const result=await c.executeJavaScript('('+scenario.toString()+')().catch(e=>({error:e.stack}))',true)
  console.log(result)
  if(process.env.CAPTURE_TABLE) {
    c.sendInputEvent({type:'mouseMove',x:50,y:750})
    await wait(250)
    fs.writeFileSync(path.resolve(__dirname,'../build/table-test.png'),(await c.capturePage()).resize({width:1000}).toPNG())
  }
  if(result.error) throw Error(result.error)
  await c.reload()
  await new Promise(r=>c.once('did-finish-load',r))
  await wait(500)
  if(!await c.executeJavaScript(`(() => {
    const cells=document.querySelectorAll('.table-cell')
    return cells.length===16 && !document.querySelector('.in-range') && cells[0].offsetWidth===200 && cells[0].offsetHeight===100 &&
      cells[5].textContent.includes('新增内容') && cells[5].lastElementChild.style.textDecoration==='underline' &&
      cells[11].lastElementChild.style.fontStyle==='italic' && cells[10].querySelector('.cell-play') &&
      document.querySelectorAll('.table-cell img').length===4 && document.querySelectorAll('.cell-play').length===2
  })()`))throw Error('reload')
  console.log('Table media, drag sizing, middle insertion/deletion, range deletion, context menu, multi-selection, batch formats, clear, undo, PNG and reload passed')
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
