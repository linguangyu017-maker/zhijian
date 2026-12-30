/// <reference types="vite/client" />

interface ZhijianFiles {
  pickSave: (name: string) => Promise<string | null>
  pickOpen: () => Promise<{ path: string; text: string } | null>
  readPath: (filePath: string, previewOnly?: boolean) => Promise<{ path: string; text: string }>
  pathForFile: (file: File) => string
  write: (path: string, text: string) => Promise<void>
  newWindow: () => Promise<boolean>
  openBoard: (filePath: string) => Promise<boolean>
  openBoardText: (text: string) => Promise<boolean>
  takeBoot: () => Promise<{ path: string | null; text: string } | null>
  rename: (filePath: string, name: string) => Promise<string>
  onBeforeClose: (handler: () => void) => void
  finishClose: (ok: boolean) => Promise<void>
}

interface Window {
  zhijian?: ZhijianFiles
}
