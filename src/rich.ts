import type { Format, Run, TextMark, TextMarks } from './types'

export const markButtons = [
  ['bold', 'B', '加粗'],
  ['italic', 'I', '斜体'],
  ['underline', 'U', '下划线'],
] as const

export function markShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>) {
  if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey) return
  return markButtons.find(([, letter]) => letter === event.key.toUpperCase())?.[0]
}

export function readMarks(value: unknown): TextMarks | undefined {
  if (!value || typeof value !== 'object') return
  const marks: TextMarks = {}
  for (const [key] of markButtons) if ((value as TextMarks)[key] === true) marks[key] = true
  return Object.keys(marks).length ? marks : undefined
}

export function markStyle(marks?: TextMarks | null, weight?: number) {
  return {
    fontWeight: marks?.bold ? 750 : weight,
    fontStyle: marks?.italic ? 'italic' : undefined,
    textDecoration: marks?.underline ? 'underline' : undefined,
  }
}

export function setMark(format: Format | null | undefined, key: TextMark, enabled: boolean) {
  const next = { ...format }
  if (enabled) next[key] = true
  else delete next[key]
  return next
}

export function validLink(link: unknown) {
  if (typeof link !== 'string' || link.length > 2048) return
  try {
    const url = new URL(link)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    return
  }
}
export function cleanRuns(value: unknown, length: number): Run[] | undefined {
  if (!Array.isArray(value)) return
  const result: Run[] = []
  let cursor = 0
  for (const run of value.slice(0, 4000)) {
    if (!run?.format || !Number.isInteger(run.start) || !Number.isInteger(run.end)) continue
    const start = Math.max(cursor, run.start),
      end = Math.min(length, run.end)
    if (start >= end) continue
    const format: Format = {}
    for (const key of ['bold', 'italic', 'underline', 'strike', 'highlight'] as const)
      if (run.format[key] === true) format[key] = true
    const color = run.format.color
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) format.color = color
    const link = validLink(run.format.link)
    if (link) format.link = link
    if (Object.keys(format).length) result.push({ start, end, format })
    cursor = end
  }
  return result.length ? result : undefined
}
export function expand(text: string, runs?: Run[]) {
  const styles = Array<Format>(text.length).fill({})
  runs?.forEach((r) => styles.fill(r.format, r.start, r.end))
  return styles
}
export function pack(styles: Format[]) {
  const runs: Run[] = []
  let prev = ''
  styles.forEach((format, i) => {
    const key = JSON.stringify(format)
    if (key !== '{}') {
      if (key === prev) runs[runs.length - 1].end++
      else runs.push({ start: i, end: i + 1, format })
    }
    prev = key
  })
  return runs.length ? runs : undefined
}
export function rebase(text: string, next: string, runs?: Run[], cursor?: number, typing?: Format) {
  if (!runs?.length && !typing) return
  let start = 0,
    tail = 0
  while (start < Math.min(text.length, next.length, cursor ?? Infinity) && text[start] === next[start]) start++
  while (tail < Math.min(text.length, next.length) - start && text[text.length - tail - 1] === next[next.length - tail - 1])
    tail++
  const styles = expand(text, runs)
  styles.splice(
    start,
    text.length - tail - start,
    ...Array(next.length - tail - start).fill(typing ?? styles[start - 1] ?? styles[start] ?? {}),
  )
  return pack(styles)
}
