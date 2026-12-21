export type Hsv = { h: number; s: number; v: number }

export const COLOR_BOARD = [
  '#FFFFFF',
  '#F7F4EE',
  '#F3E3A1',
  '#F6CDB2',
  '#F3C6D4',
  '#D5E4C6',
  '#C9DEF6',
  '#E0D2F6',
  '#E8E2D6',
  '#F8D7A8',
  '#F0B7A0',
  '#E7A3B8',
  '#B7D4A4',
  '#9FCBEA',
  '#C4B0E6',
  '#C9BBA8',
  '#221E1A',
  '#4A433C',
  '#6F675F',
  '#8A8178',
  '#C44832',
  '#D4652F',
  '#C4962C',
  '#3E6B4F',
  '#2A7A72',
  '#2C6B8A',
  '#2C4E7A',
  '#5C4580',
  '#8C2E24',
  '#8A4B16',
  '#6E5A16',
  '#1E4034',
]

export function clamp01(n: number) {
  return Math.min(1, Math.max(0, n))
}

export function parseHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const [r, g, b] = raw
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`
  return null
}

export function hexToRgb(hex: string) {
  const parsed = parseHex(hex)
  if (!parsed) return null
  return {
    r: Number.parseInt(parsed.slice(1, 3), 16),
    g: Number.parseInt(parsed.slice(3, 5), 16),
    b: Number.parseInt(parsed.slice(5, 7), 16),
  }
}

export function rgbToHex(r: number, g: number, b: number) {
  const channel = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')
  return `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase()
}

export function rgbToHsv(r: number, g: number, b: number): Hsv {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToRgb(hsv: Hsv) {
  const h = ((hsv.h % 360) + 360) % 360
  const s = clamp01(hsv.s)
  const v = clamp01(hsv.v)
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let rp = 0
  let gp = 0
  let bp = 0
  if (h < 60) [rp, gp, bp] = [c, x, 0]
  else if (h < 120) [rp, gp, bp] = [x, c, 0]
  else if (h < 180) [rp, gp, bp] = [0, c, x]
  else if (h < 240) [rp, gp, bp] = [0, x, c]
  else if (h < 300) [rp, gp, bp] = [x, 0, c]
  else [rp, gp, bp] = [c, 0, x]
  return { r: (rp + m) * 255, g: (gp + m) * 255, b: (bp + m) * 255 }
}

export function hsvToHex(hsv: Hsv) {
  const { r, g, b } = hsvToRgb(hsv)
  return rgbToHex(r, g, b)
}

export function colorToHsv(color: string): Hsv {
  const rgb = color === 'transparent' ? null : hexToRgb(color)
  if (!rgb) return { h: 24, s: 0.18, v: 0.97 }
  return rgbToHsv(rgb.r, rgb.g, rgb.b)
}

export function paperDots(color: string) {
  const rgb = hexToRgb(color)
  if (!rgb) return 'rgba(70, 55, 40, 0.42)'
  const lum = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000
  return lum < 150 ? 'rgba(247, 243, 236, 0.34)' : 'rgba(70, 55, 40, 0.42)'
}

export function sameColor(a: string, b: string) {
  if (a === 'transparent' || b === 'transparent') return a === b
  return a.toUpperCase() === b.toUpperCase()
}
