export function fileLabel(filePath: string) {
  const name = filePath.split(/[/\\]/).pop()
  return name || filePath
}

/** 从磁盘路径推断白板标题（不含扩展名）。 */
export function boardNameFromPath(filePath: string) {
  const base = filePath.split(/[/\\]/).pop() || ''
  const stripped = base.replace(/\.zhijian\.json$/i, '').replace(/\.json$/i, '').trim()
  return stripped.slice(0, 40) || '未命名'
}

export function namesMatchPath(name: string, filePath: string) {
  return name.trim() === boardNameFromPath(filePath)
}

export function explainFileError(error: unknown) {
  const message = error instanceof Error ? error.message : '没有完成'
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
}

export function pickLocalFile() {
  return new Promise<File | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    let settled = false
    const finish = (file: File | null) => {
      if (settled) return
      settled = true
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    window.addEventListener('focus', () => window.setTimeout(() => finish(null), 500), { once: true })
    input.click()
  })
}
