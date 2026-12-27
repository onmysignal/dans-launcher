'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dansLauncher', {
  getState: () => ipcRenderer.invoke('get-state'),
  selectGame: (gameId) => ipcRenderer.invoke('select-game', gameId),
  play: (gameId, options) => ipcRenderer.invoke('play-game', gameId, options || {}),
  openFolder: (gameId) => ipcRenderer.invoke('open-folder', gameId),
  rollback: (gameId) => ipcRenderer.invoke('rollback-game', gameId),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  refreshCatalog: () => ipcRenderer.invoke('refresh-catalog'),
  windowMin: () => ipcRenderer.send('window-min'),
  windowMax: () => ipcRenderer.send('window-max'),
  windowClose: () => ipcRenderer.send('window-close'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('state', listener);
    return () => ipcRenderer.removeListener('state', listener);
  },
});
