'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DansLauncher', {
  gameId: ipcRenderer.sendSync('game-id'),
  saveDir: ipcRenderer.sendSync('game-save-dir'),
  readSave: (name) => ipcRenderer.invoke('game-read-save', name),
  writeSave: (name, contents) => ipcRenderer.invoke('game-write-save', name, contents),
});
