import { endpoints, figurePath, padding } from './flow'
import { tableLayout } from './tableLayout'
import { materializeArrow } from './model'
import { expand } from './rich'
import { paperDots } from './color'
import { arrowSegments, connectionCenter, contrastInk, inkOn, resolveEnds, unionBounds } from './geometry'
import { findMindNode, layoutMind, mindLabel, mindLinks } from './mind'
import { tableCellFill } from './model'
import type { AlignX, AlignY, Camera, Item, Run } from './types'
import { penLook } from './types'
import { fontStack, GRID } from './types'

const imageCache = new Map<string, HTMLImageElement>()

function cachedImage(src: string) {
  const found = imageCache.get(src)
  if (found) return found
  const img = new Image()
  img.src = src
  imageCache.set(src, img)
  return img
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    const source = para.length ? para : ''
    if (!source) {
      lines.push('')
      continue
    }
    for (const ch of source) {
      const next = line + ch
      if (line && ctx.measureText(next).width > maxWidth) {
        lines.push(line)
        line = ch
      } else line = next
    }
    lines.push(line)
  }
  return lines
}

function fillTextBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  font: string,
  color: string,
  alignX: AlignX,
  alignY: AlignY,
  padX: number,
  padTop: number,
  padBottom: number,
  lineRatio: number,
  runs?:Run[],
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = alignX
  ctx.textBaseline = 'top'
  const lines = wrap(ctx, text, Math.max(12, w - padX * 2))
  const sizeMatch = font.match(/(\d+(?:\.\d+)?)px/)
  const lineHeight = (sizeMatch ? Number(sizeMatch[1]) : 15) * lineRatio
  if(runs?.length){
    const styles=expand(text,runs)
    const rows:{width:number,chars:{ch:string,index:number,width:number,font:string}[]}[]=[{width:0,chars:[]}]
    let index=0
    for(const ch of text){
      const f=styles[index]
      if(ch==='\n'){rows.push({width:0,chars:[]});index++;continue}
      ctx.font=(f.italic?'italic ':'')+(f.bold?font.replace(/^\d+ /,'750 '):font)
      const width=ctx.measureText(ch).width
      let row=rows[rows.length-1]
      if(row.width && row.width+width>w-2*padX+1){row={width:0,chars:[]};rows.push(row)}
      row.chars.push({ch,index,width,font:ctx.font})
      row.width+=width
      index+=ch.length
    }
    const extra=Math.max(0,h-padTop-padBottom-rows.length*lineHeight)
    let top=y+padTop+(alignY==='middle'?extra/2:alignY==='bottom'?extra:0)
    ctx.textAlign='left'
    ctx.textBaseline='middle'
    for(const row of rows){
      let left=alignX==='center'?x+(w-row.width)/2:alignX==='right'?x+w-padX-row.width:x+padX
      for(const c of row.chars){
        const f=styles[c.index]
        ctx.font=c.font
        if(f.highlight){ctx.fillStyle='#ffe782';ctx.fillRect(left,top,c.width,lineHeight)}
        ctx.fillStyle=f.color||(f.link?'#2563bb':color)
        ctx.fillText(c.ch,left,top+lineHeight*.5)
        if(f.underline||f.link)ctx.fillRect(left,top+lineHeight*.87,c.width,Math.max(1,lineHeight/20))
        if(f.strike)ctx.fillRect(left,top+lineHeight*.5,c.width,Math.max(1,lineHeight/20))
        left+=c.width
      }
      top+=lineHeight
    }
    ctx.restore()
    return
  }
  const block = lines.length * lineHeight
  const innerH = Math.max(0, h - padTop - padBottom)
  let top = y + padTop
  if (alignY === 'middle') top += Math.max(0, (innerH - block) / 2)
  if (alignY === 'bottom') top += Math.max(0, innerH - block)
  const left = alignX === 'center' ? x + w / 2 : alignX === 'right' ? x + w - padX : x + padX
  for (const line of lines) {
    if (top > y + h) break
    ctx.fillText(line, left, top)
    top += lineHeight
  }
  ctx.restore()
}

function drawItem(ctx: CanvasRenderingContext2D, item: Item, items: Item[], paper: string) {
  if (item.type === 'frame') {
    ctx.save()
    ctx.strokeStyle = item.color
    ctx.lineWidth = 1.6
    ctx.setLineDash([7, 6])
    roundRect(ctx, item.x, item.y, item.w, item.h, 16)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = '600 13px "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = item.color
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(item.title || '画框', item.x + 2, item.y - 6)
    ctx.restore()
    return
  }
  if (item.type === 'sticky') {
    ctx.save()
    ctx.shadowColor = 'rgba(60,40,20,0.12)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 8
    ctx.fillStyle = item.color
    roundRect(ctx, item.x, item.y, item.w, item.h, 4)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = 'rgba(80,50,20,0.08)'
    ctx.beginPath()
    ctx.moveTo(item.x + item.w - 18, item.y)
    ctx.lineTo(item.x + item.w, item.y)
    ctx.lineTo(item.x + item.w, item.y + 18)
    ctx.closePath()
    ctx.fill()
    if (item.text) {
      fillTextBox(ctx, item.text, item.x, item.y, item.w, item.h, `500 ${item.fontSize}px ${fontStack(item.fontFamily)}`, '#221E1A', item.alignX, item.alignY, 18, 16, 18, 1.45, item.runs)
    }
    return
  }
  if (item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond') {
    ctx.save()
    ctx.beginPath()
    const shape = new Path2D()
    if (item.figure) shape.addPath(new Path2D(figurePath(item.figure,item.w,item.h)),new DOMMatrix().translate(item.x,item.y))
    else if (item.type === 'rect') roundRect(ctx, item.x, item.y, item.w, item.h, 12)
    else if (item.type === 'ellipse') ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, item.w / 2, item.h / 2, 0, 0, Math.PI * 2)
    else {
      ctx.moveTo(item.x + item.w / 2, item.y)
      ctx.lineTo(item.x + item.w, item.y + item.h / 2)
      ctx.lineTo(item.x + item.w / 2, item.y + item.h)
      ctx.lineTo(item.x, item.y + item.h / 2)
      ctx.closePath()
    }
    if (item.fill !== 'transparent') {
      ctx.fillStyle = item.fill
      if(item.figure) ctx.fill(shape)
      else ctx.fill()
    }
    ctx.shadowColor = 'transparent'
    ctx.lineWidth = 1.8
    ctx.strokeStyle = item.stroke
    if(item.figure) ctx.stroke(shape)
    else ctx.stroke()
    ctx.restore()
    if (item.text) {
      const [px,pt,pb]=padding(item)
      fillTextBox(
        ctx,
        item.text,
        item.x,
        item.y,
        item.w,
        item.h,
        `500 ${item.fontSize}px ${fontStack(item.fontFamily)}`,
        inkOn(item.fill, paper),
        item.alignX,
        item.alignY,
        item.w * px,
        item.h * pt,
        item.h * pb,
        1.4, item.runs,
      )
    }
    return
  }
  if (item.type === 'table') {
    drawTable(ctx, item, paper)
    return
  }
  if (item.type === 'mind') {
    drawMind(ctx, item)
    return
  }
  if (item.type === 'text' && item.text) {
    const display = item.fontSize >= 36
    ctx.save()
    ctx.font = `${display ? 600 : 500} ${item.fontSize}px ${fontStack(item.fontFamily)}`
    ctx.fillStyle = item.color
    ctx.textAlign = item.alignX
    ctx.textBaseline = 'top'
    ctx.letterSpacing = display ? `${-0.045 * item.fontSize}px` : '0px'
    const lineHeight = item.fontSize * (display ? 1.12 : 1.35)
    const lines = item.text.split('\n')
    if(item.runs?.length){
      fillTextBox(ctx,item.text,item.x,item.y,item.w,item.h,ctx.font,item.color,item.alignX,item.alignY,0,0,0,display?1.12:1.35,item.runs)
      ctx.restore()
      return
    }
    const block=lines.length*lineHeight
    let top = item.y
    if (item.alignY === 'middle') top += Math.max(0, (item.h - block) / 2)
    if (item.alignY === 'bottom') top += Math.max(0, item.h - block)
    const left = item.alignX === 'center' ? item.x + item.w / 2 : item.alignX === 'right' ? item.x + item.w : item.x
    lines.forEach((line, index) => {
      ctx.fillText(line, left, top + index * lineHeight)
    })
    ctx.restore()
    return
  }
  if (item.type === 'path' && item.points.length) {
    const look = penLook(item.penStyle, item.strokeWidth)
    ctx.save()
    ctx.strokeStyle = item.stroke
    ctx.lineWidth = item.strokeWidth
    ctx.lineCap = look.cap
    ctx.lineJoin = look.join
    ctx.globalAlpha = look.opacity
    ctx.setLineDash(look.dash ? look.dash.split(' ').map(Number) : [])
    ctx.beginPath()
    ctx.moveTo(item.points[0].x, item.points[0].y)
    for (const point of item.points.slice(1)) ctx.lineTo(point.x, point.y)
    ctx.stroke()
    ctx.restore()
    return
  }
  if (item.type === 'arrow') {
    const { a, b } = resolveEnds(item, items)
    const segments = arrowSegments(a, b, item.route)
    ctx.save()
    ctx.strokeStyle = item.stroke
    ctx.fillStyle = item.stroke
    ctx.lineWidth = item.strokeWidth
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(segments[0][0].x, segments[0][0].y)
    for (const [, p] of segments) ctx.lineTo(p.x, p.y)
    if(item.dashed)ctx.setLineDash([8,6])
    ctx.stroke()
    ctx.setLineDash([])
    for(const {d,fill} of endpoints(segments,item,item.strokeWidth)){
      if(!d)continue
      const path=new Path2D(d)
      if(fill)ctx.fill(path)
      ctx.stroke(path)
    }
    if(item.label){
      ctx.font='14px "Microsoft Yahei", sans-serif'
      ctx.textAlign='center'
      ctx.textBaseline='middle'
      const {x,y}=connectionCenter(a,b,item.route)
      ctx.strokeStyle=paper
      ctx.lineWidth=5
      ctx.strokeText(item.label,x,y)
      ctx.fillText(item.label,x,y)
    }
    ctx.restore()
    return
  }
  if (item.type === 'image') {
    const live = [...document.querySelectorAll('img')].find((img) => img.src === item.src && img.complete && img.naturalWidth)
    const img = live ?? cachedImage(item.src)
    if (img.complete && img.naturalWidth) ctx.drawImage(img, item.x, item.y, item.w, item.h)
    return
  }
  if (item.type === 'video') {
    const live = [...document.querySelectorAll('img')].find((img) => img.src === item.poster && img.complete && img.naturalWidth)
    const img = live ?? cachedImage(item.poster)
    if (img.complete && img.naturalWidth) ctx.drawImage(img, item.x, item.y, item.w, item.h)
    const radius = Math.max(10, Math.min(item.w, item.h) * 0.12)
    const cx = item.x + item.w / 2
    const cy = item.y + item.h / 2
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34,30,26,0.72)'
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx - radius * 0.28, cy - radius * 0.42)
    ctx.lineTo(cx - radius * 0.28, cy + radius * 0.42)
    ctx.lineTo(cx + radius * 0.48, cy)
    ctx.closePath()
    ctx.fillStyle = '#FBF8F3'
    ctx.fill()
    ctx.restore()
    return
  }
  if (item.type === 'notion') {
    ctx.save()
    ctx.shadowColor = 'rgba(60,40,20,0.1)'
    ctx.shadowBlur = 16
    ctx.shadowOffsetY = 8
    ctx.fillStyle = '#FBF8F3'
    roundRect(ctx, item.x, item.y, item.w, item.h, 12)
    ctx.fill()
    ctx.restore()
    ctx.strokeStyle = 'rgba(34,30,26,0.1)'
    ctx.lineWidth = 1
    roundRect(ctx, item.x, item.y, item.w, item.h, 12)
    ctx.stroke()
    ctx.font = '600 15px "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = '#221E1A'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`${item.icon}  ${item.title}`.slice(0, 28), item.x + 16, item.y + 16)
    if (item.excerpt) {
      fillTextBox(ctx, item.excerpt, item.x, item.y + 28, item.w, item.h - 36, '400 13px "Noto Sans SC", "Microsoft YaHei", sans-serif', '#6F675F', 'left', 'top', 16, 16, 16, 1.45)
    }
  }
}

function drawTable(ctx: CanvasRenderingContext2D, item: Extract<Item, { type: 'table' }>, paper: string) {
  const ink = inkOn(item.fill, paper)
  const layout = tableLayout(item)
  ctx.save()
  if (item.fill !== 'transparent') {
    ctx.fillStyle = item.fill
    ctx.fillRect(item.x, item.y, item.w, item.h)
  }
  ctx.fillStyle = ink === '#221E1A' ? 'rgba(34,30,26,0.07)' : 'rgba(251,248,243,0.14)'
  ctx.fillRect(item.x, item.y, item.w, layout.heights[0])
  for (let row = 0; row < item.rows; row++) {
    for (let col = 0; col < item.cols; col++) {
      const custom = tableCellFill(item, row * item.cols + col)
      if (!custom) continue
      ctx.fillStyle = custom
      ctx.fillRect(item.x + layout.x[col], item.y + layout.y[row], layout.widths[col], layout.heights[row])
    }
  }
  ctx.strokeStyle = item.stroke
  ctx.lineWidth = 1.5
  ctx.strokeRect(item.x, item.y, item.w, item.h)
  ctx.beginPath()
  for (let col = 1; col < item.cols; col++) {
    ctx.moveTo(item.x + layout.x[col], item.y)
    ctx.lineTo(item.x + layout.x[col], item.y + item.h)
  }
  for (let row = 1; row < item.rows; row++) {
    ctx.moveTo(item.x, item.y + layout.y[row])
    ctx.lineTo(item.x + item.w, item.y + layout.y[row])
  }
  ctx.stroke()
  ctx.restore()
  for (let row = 0; row < item.rows; row++) {
    for (let col = 0; col < item.cols; col++) {
      const index = row * item.cols + col
      const text = item.cells[index]
      const media = item.cellMedia[index]
      const cw = layout.widths[col]
      const ch = layout.heights[row]
      const x = item.x + layout.x[col]
      const y = item.y + layout.y[row]
      const inset = media && text ? cw * 0.45 : 0
      if (media) {
        const img = cachedImage(media.type === 'video' ? media.poster : media.src)
        const width = inset || cw
        const cx = x + width / 2
        const cy = y + ch / 2
        if (img.complete && img.naturalWidth && img.naturalHeight && width > 6 && ch > 6) {
          const scale = Math.min((width - 6) / img.naturalWidth, (ch - 6) / img.naturalHeight)
          const w = img.naturalWidth * scale
          const h = img.naturalHeight * scale
          ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h)
          if (media.type === 'video') {
            const r = Math.min(12, width / 3, ch / 3)
            ctx.save()
            ctx.fillStyle = 'rgba(33,28,23,.74)'
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, 2 * Math.PI)
            ctx.fill()
            ctx.fillStyle = '#fff'
            ctx.beginPath()
            ctx.moveTo(cx - r * .3, cy - r * .45)
            ctx.lineTo(cx + r * .46, cy)
            ctx.lineTo(cx - r * .3, cy + r * .45)
            ctx.fill()
            ctx.restore()
          }
        }
      }
      if (!text) continue
      fillTextBox(
        ctx,
        text,
        x + inset,
        y,
        cw - inset,
        ch,
        `${row === 0 ? 650 : 500} ${item.fontSize}px ${fontStack(item.fontFamily)}`,
        inkOn(tableCellFill(item, row * item.cols + col) || item.fill, paper),
        item.alignX,
        item.alignY,
        8,
        4,
        4,
        1.35,
        item.cellMarks?.[index] ? [{ start: 0, end: text.length, format: item.cellMarks[index] }] : undefined,
      )
    }
  }
}

function drawMind(ctx: CanvasRenderingContext2D, item: Extract<Item, { type: 'mind' }>) {
  const laid = layoutMind(item.root, item.fontSize, fontStack(item.fontFamily))
  const ink = contrastInk(item.fill)
  ctx.save()
  ctx.translate(item.x, item.y)
  ctx.strokeStyle = item.stroke
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  for (const link of mindLinks(item.root, laid.boxes)) {
    ctx.beginPath()
    ctx.moveTo(link.x1, link.y1)
    ctx.bezierCurveTo(link.c1, link.y1, link.c2, link.y2, link.x2, link.y2)
    ctx.stroke()
  }
  for (const box of laid.boxes) {
    const root = box.depth === 0
    ctx.beginPath()
    if (root) {
      const radius = box.h / 2
      roundRect(ctx, box.x, box.y, box.w, box.h, radius)
      ctx.fillStyle = item.fill
      ctx.fill()
    } else {
      roundRect(ctx, box.x, box.y, box.w, box.h, 8)
      ctx.fillStyle = '#FBF8F3'
      ctx.fill()
      ctx.strokeStyle = item.stroke
      ctx.stroke()
    }
    const node = findMindNode(item.root, box.id)
    const label = mindLabel(node?.text ?? '', box.depth)
    const marks = node?.marks
    ctx.fillStyle = root ? ink : '#221E1A'
    ctx.font = `${marks?.italic ? 'italic ' : ''}${marks?.bold ? 750 : root ? 650 : 500} ${item.fontSize}px ${fontStack(item.fontFamily)}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, box.x + box.w / 2, box.y + box.h / 2)
    if (marks?.underline) {
      const width = ctx.measureText(label).width
      ctx.fillRect(box.x + (box.w - width) / 2, box.y + box.h / 2 + item.fontSize * .52, width, Math.max(1, item.fontSize / 16))
    }
  }
  ctx.restore()
}

function paintBoard(ctx: CanvasRenderingContext2D, items: Item[], camera: Camera, width: number, height: number, background: string, name: string, stamp = true, dots = true) {
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  if (dots) {
    ctx.fillStyle = paperDots(background)
    const gap = GRID * camera.zoom
    const ox = ((camera.panX % gap) + gap) % gap
    const oy = ((camera.panY % gap) + gap) % gap
    for (let x = ox; x < width; x += gap) {
      for (let y = oy; y < height; y += gap) {
        ctx.beginPath()
        ctx.arc(x, y, 1.15, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.save()
  ctx.translate(camera.panX, camera.panY)
  ctx.scale(camera.zoom, camera.zoom)
  for (const item of [...items].sort((a, b) => a.z - b.z)) {
    const rot = item.rotation || 0
    if (!rot || item.type === 'arrow' || item.type === 'path') {
      drawItem(ctx, item, items, background)
      continue
    }
    const cx = item.x + item.w / 2
    const cy = item.y + item.h / 2
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((rot * Math.PI) / 180)
    ctx.translate(-cx, -cy)
    drawItem(ctx, item, items, background)
    ctx.restore()
  }
  ctx.restore()
  if (!stamp) return
  ctx.font = '500 12px "Noto Sans SC", "Microsoft YaHei", sans-serif'
  ctx.fillStyle = 'rgba(34,30,26,0.45)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(name || '纸间', 18, height - 16)
}

function loadPicture(src: string) {
  return new Promise<void>((resolve) => {
    const img = cachedImage(src)
    if (img.complete) {
      resolve()
      return
    }
    const done = () => resolve()
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
    window.setTimeout(done, 4000)
  })
}

async function waitForMedia(items: Item[]) {
  const sources = items.flatMap((item) => {
    if (item.type === 'table') return item.cellMedia.flatMap(media => media ? [media.type === 'video' ? media.poster : media.src] : [])
    if (item.type === 'image') return [item.src]
    if (item.type === 'video') return [item.poster]
    return []
  })
  await Promise.all(sources.map(loadPicture))
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

export async function renderBoardPreview(items: Item[], name: string, background: string, dots = true) {
  await document.fonts.load('500 16px "Noto Sans SC"').catch(() => undefined)
  await waitForMedia(items)
  const bounds = items.length ? unionBounds(items) : { x: 0, y: 0, w: 960, h: 640 }
  const pad = 56
  const worldW = bounds.w + pad * 2
  const worldH = bounds.h + pad * 2
  const scale = Math.min(1.4, 1600 / Math.max(worldW, worldH))
  const width = Math.max(360, Math.round(worldW * scale))
  const height = Math.max(260, Math.round(worldH * scale))
  const camera = {
    zoom: scale,
    panX: pad * scale - bounds.x * scale,
    panY: pad * scale - bounds.y * scale,
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('没有画出预览图')
  paintBoard(ctx, items, camera, width, height, background, name, true, dots)
  const png = await canvasBlob(canvas, 'image/png')
  if (png && png.size <= 4_500_000) return png
  const jpeg = await canvasBlob(canvas, 'image/jpeg', 0.86)
  if (!jpeg) throw new Error('没有画出预览图')
  return jpeg
}

export async function renderBoardThumb(items: Item[], background: string, dots = true) {
  if (!items.length) return null
  await document.fonts.load('500 16px "Noto Sans SC"').catch(() => undefined)
  await waitForMedia(items)
  const bounds = unionBounds(items)
  const pad = 28
  const worldW = bounds.w + pad * 2
  const worldH = bounds.h + pad * 2
  const width = 320
  const height = 200
  const scale = Math.min(width / worldW, height / worldH)
  const camera = {
    zoom: scale,
    panX: (width - worldW * scale) / 2 + pad * scale - bounds.x * scale,
    panY: (height - worldH * scale) / 2 + pad * scale - bounds.y * scale,
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  paintBoard(ctx, items, camera, width, height, background, '', false, dots)
  for (const quality of [0.68, 0.52, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= 36_000) return url
  }
  return canvas.toDataURL('image/jpeg', 0.32)
}

async function singleImagePng(src: string): Promise<Blob> {
  // Reuse the stored PNG directly. Other formats need PNG encoding for ClipboardItem.
  if (/^data:image\/png[;,]/i.test(src)) {
    const blob = await (await fetch(src)).blob()
    return blob.slice(0, blob.size, 'image/png')
  }
  const image = cachedImage(src)
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('图片太大')
  ctx.drawImage(image, 0, 0)
  const png = await canvasBlob(canvas, 'image/png')
  if (!png) throw new Error('没有生成图片')
  return png
}

export async function selectionImage(all:Item[],ids:string[],paper:string){
  const items=all.filter(x=>ids.includes(x.id)).map(item=>{
    if(item.type!=='arrow')return item
    const arrow=materializeArrow(item,all)
    delete arrow.from
    delete arrow.to
    return arrow
  })
  if(!items.length)throw new Error('请先选择对象')
  if (items.length === 1 && items[0].type === 'image') return singleImagePng(items[0].src)
  const b=unionBounds(items)
  const pad=32, w=b.w+pad*2,h=b.h+pad*2
  const zoom=Math.min(2,8192/w,8192/h,Math.sqrt(24_000_000/(w*h)))
  await Promise.all([Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,900))]),waitForMedia(items)])
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(w*zoom)
  canvas.height=Math.ceil(h*zoom)
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('图片太大')
  paintBoard(ctx,items,{zoom,panX:(pad-b.x)*zoom,panY:(pad-b.y)*zoom},canvas.width,canvas.height,paper,'',false,false)
  const png=await canvasBlob(canvas,'image/png')
  if(!png) throw new Error('没有生成图片')
  return png
}

export async function exportViewport(items: Item[], camera: Camera, width: number, height: number, name: string, background: string, dots = true) {
  await waitForMedia(items)
  await document.fonts.load('500 16px "Noto Sans SC"').catch(() => undefined)
  const canvas = document.createElement('canvas')
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(dpr, dpr)
  paintBoard(ctx, items, camera, width, height, background, name, true, dots)
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = `${name || '纸间'}.png`
  link.click()
}
