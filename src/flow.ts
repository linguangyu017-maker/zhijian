import type { Figure, Point, LineOptions, ShapeItem } from './types'
import { routes, marks } from './types'

export function known<T extends object>(map: T, key: unknown): keyof T | undefined {
  return typeof key === 'string' && Object.hasOwn(map, key) ? (key as keyof T) : undefined
}
export function lineOptions(raw: Record<string, unknown>): LineOptions {
  return {
    route: known(routes, raw.route),
    startMark: known(marks, raw.startMark),
    endMark: known(marks, raw.endMark),
    dashed: raw.dashed === true,
  }
}

export function figurePath(kind: Figure, w: number, h: number) {
  const polygon = (...coords: number[]) => 'M' + coords.map((v, i) => v * (i % 2 ? h : w)).join(' ') + 'Z'
  const r = Math.min(w, h) * (kind === 'terminal' ? 0.5 : 0.2)
  switch (kind) {
    case 'triangle':
      return polygon(0.5, 0, 1, 1, 0, 1)
    case 'hex':
      return polygon(0.2, 0, 0.8, 0, 1, 0.5, 0.8, 1, 0.2, 1, 0, 0.5)
    case 'star':
      return polygon(
        ...Array.from({ length: 10 }, (_, i) => {
          const a = (i * Math.PI) / 5,
            radius = i % 2 ? 0.21 : 0.5
          return [0.5 + radius * Math.sin(a), 0.55 - radius * 1.1 * Math.cos(a)]
        }).flat(),
      )
    case 'input':
      return polygon(0.18, 0, 1, 0, 0.82, 1, 0, 1)
    case 'manual':
      return polygon(0, 0, 1, 0, 0.82, 1, 0.18, 1)
    case 'terminal':
    case 'round':
      return `M${r} 0 H${w - r} Q${w} 0 ${w} ${r} V${h - r} Q${w} ${h} ${w - r} ${h} H${r} Q0 ${h} 0 ${h - r} V${r} Q0 0 ${r} 0Z`
    case 'delay':
      return `M0 0 H${w * 0.65} C${w * 1.11} 0 ${w * 1.11} ${h} ${w * 0.65} ${h} H0Z`
    case 'process':
      return polygon(0, 0, 1, 0, 1, 1, 0, 1) + `M${w * 0.1} 0V${h} M${w * 0.9} 0V${h}`
    case 'database':
      return `M0 ${h * 0.13} C0 ${-h * 0.04} ${w} ${-h * 0.04} ${w} ${h * 0.13} V${h * 0.87} C${w} ${h * 1.04} 0 ${h * 1.04} 0 ${h * 0.87}Z M0 ${h * 0.13} C0 ${h * 0.3} ${w} ${h * 0.3} ${w} ${h * 0.13}`
    case 'document':
      return polygon(0, 0, 1, 0, 1, 0.87).slice(0, -1) + `C${w * 0.63} ${h * 0.57} ${w * 0.37} ${h * 1.17} 0 ${h * 0.87}Z`
    case 'square':
      return polygon(0, 0, 1, 0, 1, 1, 0, 1)
  }
}
export function padding(item: ShapeItem) {
  if (item.figure === 'triangle') return [0.29, 0.45, 0.1]
  if (item.figure === 'star') return [0.31, 0.38, 0.29]
  if (item.figure === 'database') return [0.12, 0.29, 0.13]
  if (item.figure === 'document') return [0.12, 0.12, 0.25]
  if (item.figure === 'input' || item.figure === 'hex' || item.figure === 'manual') return [0.2, 0.18, 0.18]
  return item.type === 'diamond' ? [0.24, 0.28, 0.28] : item.type === 'ellipse' ? [0.16, 0.2, 0.2] : [0.12, 0.18, 0.18]
}

export function endpoints(parts: [Point, Point][], style: LineOptions, width: number) {
  const first = parts[0],
    last = parts[parts.length - 1]
  function marker(kind: keyof typeof marks, p: Point, q: Point) {
    const angle = Math.atan2(p.y - q.y, p.x - q.x)
    const s = Math.max(8, width * 3.5)
    const point = (x: number, y: number) =>
      `${p.x + s * (x * Math.cos(angle) - y * Math.sin(angle))} ${p.y + s * (x * Math.sin(angle) + y * Math.cos(angle))}`
    const tip = point(0, 0)
    const d =
      kind === 'none'
        ? ''
        : kind === 'bar'
          ? `M${point(0, -0.55)} L${point(0, 0.55)}`
          : kind === 'dot'
            ? `M${p.x - s * 0.42} ${p.y}a${s * 0.42} ${s * 0.42} 0 1 0 ${s * 0.84} 0a${s * 0.42} ${s * 0.42} 0 1 0 ${-s * 0.84} 0`
            : `M${point(-1, -0.45)} L${tip} L${point(-1, 0.45)}` +
              (kind === 'diamond' ? ` L${point(-2, 0)}Z` : kind === 'open' ? '' : 'Z')
    return { d, fill: kind !== 'bar' && kind !== 'open' }
  }
  return [marker(style.startMark ?? 'none', first[0], first[1]), marker(style.endMark ?? 'arrow', last[1], last[0])]
}
