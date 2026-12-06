const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nightglass', {
  newTab: url => ipcRenderer.invoke('browser:new-tab', url),
  activateTab: id => ipcRenderer.invoke('browser:activate-tab', id),
  closeTab: id => ipcRenderer.invoke('browser:close-tab', id),
  navigate: value => ipcRenderer.invoke('browser:navigate', value),
  back: () => ipcRenderer.invoke('browser:back'),
  forward: () => ipcRenderer.invoke('browser:forward'),
  reload: () => ipcRenderer.invoke('browser:reload'),
  home: () => ipcRenderer.invoke('browser:home'),
  bookmark: () => ipcRenderer.invoke('browser:bookmark'),
  openBookmark: url => ipcRenderer.invoke('browser:open-bookmark', url),
  getHistory: () => ipcRenderer.invoke('browser:get-history'),
  clearHistory: () => ipcRenderer.invoke('browser:clear-history'),
  clearData: () => ipcRenderer.invoke('browser:clear-data'),
  onState: callback => ipcRenderer.on('browser:state', (_event, state) => callback(state))
});