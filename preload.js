const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  list: () => ipcRenderer.invoke('games:list'),
  add: (data) => ipcRenderer.invoke('games:add', data),
  update: (id, data) => ipcRenderer.invoke('games:update', id, data),
  remove: (id) => ipcRenderer.invoke('games:remove', id),
  launch: (id) => ipcRenderer.invoke('games:launch', id),
  pickExe: () => ipcRenderer.invoke('dialog:pickExe'),
  pickCover: () => ipcRenderer.invoke('dialog:pickCover'),
  showInFolder: (p) => ipcRenderer.invoke('shell:showInFolder', p),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onState: (cb) => ipcRenderer.on('game:state', (_e, data) => cb(data)),
});
