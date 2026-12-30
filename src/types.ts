export const figures = {
  square: '直角矩形', round: '圆角矩形', triangle: '三角形', hex: '六边形', star: '五角星',
  terminal: '开始 / 结束', input: '输入 / 输出', process: '子流程', database: '数据库', document: '文档', manual: '手动操作', delay: '延迟',
}
export type Figure = keyof typeof figures
export const routes = { elbow: '折线', straight: '直线', curve: '曲线' }
export const marks = { none: '无', arrow: '实心箭头', open: '开放箭头', dot: '圆点', diamond: '菱形', bar: '短线' }
export type LineOptions = {
  route?: keyof typeof routes
  startMark?: keyof typeof marks
  endMark?: keyof typeof marks
  dashed?: boolean
}
export type Format = { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; highlight?: boolean; link?: string }
export type Run = { start: number; end: number; format: Format }
export type TextMarks = Pick<Format, 'bold' | 'italic' | 'underline'>
export type TextMark = keyof TextMarks
export type Tool =
  | 'select'
  | 'hand'
  | 'sticky'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'table'
  | 'mind'
  | 'arrow'
  | 'pen'
  | 'eraser'
  | 'frame'
  | 'trash'

export type Side = 'n' | 'e' | 's' | 'w'

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export type AlignX = 'left' | 'center' | 'right'

export type AlignY = 'top' | 'middle' | 'bottom'

export type ObjectAlign = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export type DistributeAxis = 'horizontal' | 'vertical'

export type Camera = { panX: number; panY: number; zoom: number }

export type Point = { x: number; y: number }

export type Rect = { x: number; y: number; w: number; h: number }

export type EndRef = { id: string; side: Side }

interface Box {
  id: string
  x: number
  y: number
  w: number
  h: number
  z: number
  rotation?: number
  locked?: boolean
  groupId?: string
}

export type FontId = 'sans' | 'yahei' | 'song' | 'hei' | 'kai' | 'fangsong' | 'mono'

export const TEXT_FONTS: { id: FontId; label: string; stack: string }[] = [
  { id: 'sans', label: '思源黑体', stack: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif' },
  { id: 'yahei', label: '微软雅黑', stack: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { id: 'song', label: '宋体', stack: 'SimSun, "Songti SC", serif' },
  { id: 'hei', label: '黑体', stack: 'SimHei, "Heiti SC", sans-serif' },
  { id: 'kai', label: '楷体', stack: 'KaiTi, "Kaiti SC", serif' },
  { id: 'fangsong', label: '仿宋', stack: 'FangSong, "FangSong_GB2312", serif' },
  { id: 'mono', label: '等宽', stack: 'Consolas, "Courier New", monospace' },
]

export function fontIdOf(value: unknown): FontId {
  return TEXT_FONTS.some((font) => font.id === value) ? (value as FontId) : 'sans'
}

export function fontStack(value: unknown) {
  const id = fontIdOf(value)
  return TEXT_FONTS.find((font) => font.id === id)?.stack ?? TEXT_FONTS[0].stack
}

export interface StickyItem extends Box {
  emptyMarks?: TextMarks
  type: 'sticky'
  text: string
  runs?: Run[]
  color: string
  fontSize: number
  fontFamily: FontId
  alignX: AlignX
  alignY: AlignY
}

export interface TextItem extends Box {
  emptyMarks?: TextMarks
  type: 'text'
  text: string
  runs?: Run[]
  color: string
  fontSize: number
  fontFamily: FontId
  alignX: AlignX
  alignY: AlignY
}

export interface ShapeItem extends Box {
  emptyMarks?: TextMarks
  figure?: Figure
  type: 'rect' | 'ellipse' | 'diamond'
  text: string
  runs?: Run[]
  fill: string
  stroke: string
  fontSize: number
  fontFamily: FontId
  fontCap?: number
  alignX: AlignX
  alignY: AlignY
}

export interface FrameItem extends Box {
  type: 'frame'
  title: string
  color: string
}

export interface TableItem extends Box {
  type: 'table'
  rows: number
  cols: number
  colWidths?: number[]
  rowHeights?: number[]
  cells: string[]
  cellFills: string[]
  cellMarks?: (TextMarks | null)[]
  cellMedia: (CellMedia | null)[]
  fill: string
  stroke: string
  fontSize: number
  fontFamily: FontId
  alignX: AlignX
  alignY: AlignY
}

export type TableCell = { row: number; col: number }
export type CellTarget = TableCell & { tableId: string }
export type CellMedia =
  | Pick<ImageItem, 'type' | 'src' | 'name'>
  | Pick<VideoItem, 'type' | 'src' | 'name' | 'poster'>

export type MindSide = 'left' | 'right'

export interface MindNode {
  marks?: TextMarks
  id: string
  text: string
  children: MindNode[]
  side?: MindSide
}

export interface MindItem extends Box {
  type: 'mind'
  root: MindNode
  fill: string
  stroke: string
  fontSize: number
  fontFamily: FontId
}

export type PenStyle = 'pen' | 'marker' | 'highlight' | 'dash' | 'dot'

export interface PathItem extends Box {
  type: 'path'
  points: Point[]
  stroke: string
  strokeWidth: number
  penStyle: PenStyle
}

export interface ArrowItem extends Box, LineOptions {
  label?: string
  type: 'arrow'
  x2: number
  y2: number
  stroke: string
  strokeWidth: number
  from?: EndRef
  to?: EndRef
}

export interface ImageItem extends Box {
  type: 'image'
  src: string
  name: string
}

export interface VideoItem extends Box {
  type: 'video'
  src: string
  poster: string
  name: string
}

export interface NotionItem extends Box {
  type: 'notion'
  pageId: string
  title: string
  excerpt: string
  url: string
  icon: string
}

export type Item =
  | StickyItem
  | TextItem
  | ShapeItem
  | FrameItem
  | TableItem
  | MindItem
  | PathItem
  | ArrowItem
  | ImageItem
  | VideoItem
  | NotionItem

export const PEN_WIDTHS = [1.6, 3, 6, 12] as const

export const PEN_STYLES: { id: PenStyle; label: string }[] = [
  { id: 'pen', label: '钢笔' },
  { id: 'marker', label: '马克笔' },
  { id: 'highlight', label: '荧光笔' },
  { id: 'dash', label: '虚线' },
  { id: 'dot', label: '点线' },
]

export function penStyleOf(value: unknown): PenStyle {
  return value === 'marker' || value === 'highlight' || value === 'dash' || value === 'dot' ? value : 'pen'
}

export function penLook(style: PenStyle | undefined, width: number) {
  const kind = style ?? 'pen'
  if (kind === 'marker') return { cap: 'square' as const, join: 'miter' as const, dash: '', opacity: 1 }
  if (kind === 'highlight') return { cap: 'round' as const, join: 'round' as const, dash: '', opacity: 0.38 }
  if (kind === 'dash') return { cap: 'butt' as const, join: 'round' as const, dash: `${Math.max(5, width * 2.8)} ${Math.max(3.5, width * 1.8)}`, opacity: 1 }
  if (kind === 'dot') return { cap: 'round' as const, join: 'round' as const, dash: `0.01 ${Math.max(3.4, width * 2.2)}`, opacity: 1 }
  return { cap: 'round' as const, join: 'round' as const, dash: '', opacity: 1 }
}

export const FONT_SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96, 128, 160] as const

export const BOX_FONT = 15

export type Prefs = LineOptions & {
  figure?: Figure
  sticky: string
  fill: string
  textColor: string
  stroke: string
  fontSize: number
  boxFontSize: number
  fontFamily: FontId
  penWidth: number
  penStyle: PenStyle
  arrowWidth: number
  alignX: AlignX
  alignY: AlignY
}

export type StylePatch = {
  sticky?: string
  fill?: string
  textColor?: string
  stroke?: string
  fontSize?: number
  fontFamily?: FontId
  strokeWidth?: number
  penStyle?: PenStyle
  alignX?: AlignX
  alignY?: AlignY
}

export const STICKY_COLORS = ['#F3E3A1', '#F6CDB2', '#F3C6D4', '#D5E4C6', '#C9DEF6', '#E0D2F6', '#F7F4EE']
export const FILL_COLORS = ['#FFFFFF', '#221E1A', '#F3E3A1', '#C9DEF6', '#D5E4C6', '#F3C6D4', 'transparent']
export const STROKE_COLORS = ['#221E1A', '#C44832', '#3E6B4F', '#2C4E7A', '#8A8178']
export const TEXT_COLORS = ['#221E1A', '#C44832', '#3E6B4F', '#6F675F', '#2C4E7A']

export const DEFAULT_PREFS: Prefs = {
  sticky: '#F3E3A1',
  fill: '#FFFFFF',
  textColor: '#221E1A',
  stroke: '#221E1A',
  fontSize: 20,
  boxFontSize: BOX_FONT,
  fontFamily: 'sans',
  penWidth: 3,
  penStyle: 'pen',
  arrowWidth: 3,
  alignX: 'center',
  alignY: 'middle',
}

export const GRID = 28

export const BOARD_BACKGROUNDS = [
  { label: '宣纸', color: '#E4DFD4' },
  { label: '素白', color: '#F7F4EE' },
  { label: '暖沙', color: '#F3E3C4' },
  { label: '青灰', color: '#D5E3EC' },
  { label: '豆青', color: '#D9E6D6' },
  { label: '夜色', color: '#2C2824' },
] as const

export const DEFAULT_BACKGROUND = BOARD_BACKGROUNDS[0].color

export function boardBackground(value: unknown) {
  const color = typeof value === 'string' ? value.toUpperCase() : ''
  return BOARD_BACKGROUNDS.some((item) => item.color === color) ? color : DEFAULT_BACKGROUND
}
