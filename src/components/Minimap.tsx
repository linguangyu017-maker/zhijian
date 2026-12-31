import { useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useBoard } from '../context'
import { itemBounds, orderedItems, unionBounds, viewportWorld } from '../geometry'

export function Minimap() {
  const board = useBoard()
  const ref = useRef<HTMLCanvasElement>(null)
  const map = useRef({ ox: 0, oy: 0, scale: 1 })
  const scene = useMemo(() => ({
    bounds: board.items.length ? unionBounds(board.items) : null,
    boxes: orderedItems(board.items)
      .filter(item => item.type !== 'arrow' && item.type !== 'path')
      .map(item => ({ item, bounds: item.type === 'frame' ? item : itemBounds(item, board.items) })),
  }), [board.items])

  useEffect(() => {
    const canvas = ref.current
    const viewport = board.viewportRef.current
    if (!canvas || !viewport) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const width = canvas.width
    const height = canvas.height
    const view = viewportWorld(board.camera, viewport.clientWidth, viewport.clientHeight)
    const content = scene.bounds ?? view
    const minX = Math.min(view.x, content.x)
    const minY = Math.min(view.y, content.y)
    const maxX = Math.max(view.x + view.w, content.x + content.w)
    const maxY = Math.max(view.y + view.h, content.y + content.h)
    const all = { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
    const scale = Math.min((width - 16) / all.w, (height - 16) / all.h)
    const ox = (width - all.w * scale) / 2 - all.x * scale
    const oy = (height - all.h * scale) / 2 - all.y * scale
    map.current = { ox, oy, scale }
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = board.background
    ctx.fillRect(0, 0, width, height)
    for (const { item, bounds } of scene.boxes) {
      const x = ox + bounds.x * scale
      const y = oy + bounds.y * scale
      const w = Math.max(1.5, bounds.w * scale)
      const h = Math.max(1.5, bounds.h * scale)
      if (item.type === 'frame') {
        ctx.strokeStyle = '#8A8178'
        ctx.lineWidth = 1
        ctx.strokeRect(x, y, w, h)
        continue
      }
      if ((item.type === 'rect' || item.type === 'ellipse' || item.type === 'diamond' || item.type === 'table') && item.fill === 'transparent') {
        ctx.strokeStyle = item.stroke
        ctx.strokeRect(x, y, w, h)
        continue
      }
      ctx.fillStyle =
        item.type === 'sticky' ? item.color : item.type === 'text' ? '#221E1A' : item.type === 'notion' || item.type === 'image' || item.type === 'video' ? '#FBF8F3' : item.fill
      ctx.fillRect(x, y, w, h)
    }
    ctx.strokeStyle = '#C44832'
    ctx.lineWidth = 1.5
    ctx.strokeRect(ox + view.x * scale, oy + view.y * scale, view.w * scale, view.h * scale)
  }, [board.background, board.camera, scene, board.viewportRef])

  function jump(event: ReactPointerEvent<HTMLCanvasElement>) {
    const viewport = board.viewportRef.current
    const rect = event.currentTarget.getBoundingClientRect()
    if (!viewport || map.current.scale === 0) return
    const localX = ((event.clientX - rect.left) / rect.width) * event.currentTarget.width
    const localY = ((event.clientY - rect.top) / rect.height) * event.currentTarget.height
    const worldX = (localX - map.current.ox) / map.current.scale
    const worldY = (localY - map.current.oy) / map.current.scale
    const zoom = board.camera.zoom
    board.setCamera({
      zoom,
      panX: viewport.clientWidth / 2 - worldX * zoom,
      panY: viewport.clientHeight / 2 - worldY * zoom,
    })
  }

  return <canvas ref={ref} className="minimap" width={168} height={108} onPointerDown={jump} aria-label="画板缩略图" />
}
