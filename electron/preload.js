const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dashboard', {
  listCommands: () => ipcRenderer.invoke('commands:list'),
  saveCommand: (command, previousId) => ipcRenderer.invoke('commands:save', command, previousId),
  deleteCommand: (id) => ipcRenderer.invoke('commands:delete', id),
  reorderCommands: (ids) => ipcRenderer.invoke('commands:reorder', ids),
  checkDevice: () => ipcRenderer.invoke('device:check'),
  readDisplayInfo: () => ipcRenderer.invoke('device:display'),
  runCommand: (id) => ipcRenderer.invoke('adb:run', id),
  getLogPaths: () => ipcRenderer.invoke('logs:paths'),
  setLogPath: (kind, filePath) => ipcRenderer.invoke('logs:path:set', kind, filePath),
  chooseLogPath: (kind) => ipcRenderer.invoke('logs:path:choose', kind),
  captureLog: (kind, filePath) => ipcRenderer.invoke('logs:capture', kind, filePath),
  getLogDirectory: () => ipcRenderer.invoke('logs:directory'),
  chooseLogDirectory: () => ipcRenderer.invoke('logs:directory:choose'),
  resetLogDirectory: () => ipcRenderer.invoke('logs:directory:reset'),
  pullLog: (source, name) => ipcRenderer.invoke('logs:pull', source, name),
  stop: () => ipcRenderer.invoke('adb:stop'),
  installApk: () => ipcRenderer.invoke('apk:install'),
  pushFile: () => ipcRenderer.invoke('adb:push'),
  saveOutput: (content) => ipcRenderer.invoke('output:save', content),
  onAdbEvent: (handler) => ipcRenderer.on('adb:event', (_event, data) => handler(data)),
  onDeviceChanged: (handler) => ipcRenderer.on('device:changed', (_event, data) => handler(data))
});
