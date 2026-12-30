const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('zhijian', {
  pickSave: (name) => ipcRenderer.invoke('file:pick-save', name),
  pickOpen: () => ipcRenderer.invoke('file:pick-open'),
  readPath: (filePath, previewOnly = false) => ipcRenderer.invoke('file:read', filePath, previewOnly),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },
  write: (filePath, text) => ipcRenderer.invoke('file:write', filePath, text),
  newWindow: () => ipcRenderer.invoke('app:new-window'),
  openBoard: (filePath) => ipcRenderer.invoke('app:open-board', filePath),
  openBoardText: (text) => ipcRenderer.invoke('app:open-board-text', text),
  takeBoot: () => ipcRenderer.invoke('app:take-boot'),
  rename: (filePath, name) => ipcRenderer.invoke('file:rename', filePath, name),
  onBeforeClose: (handler) => {
    ipcRenderer.removeAllListeners('app:before-close')
    ipcRenderer.on('app:before-close', () => handler())
  },
  finishClose: (ok) => ipcRenderer.invoke('app:finish-close', ok),
})
