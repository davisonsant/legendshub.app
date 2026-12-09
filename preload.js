const { contextBridge, ipcRenderer } = require('electron');

/**
 * Expose secure Electron APIs to the renderer process
 */
contextBridge.exposeInMainWorld('electron', {
  isElectron: true,
  loginGoogleDrive: (clientId) => ipcRenderer.invoke('google-oauth:login', clientId),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  restartApp: () => ipcRenderer.invoke('app:restart'),
  quitAndInstall: (autoUpdater) => ipcRenderer.invoke('app:quit-and-install', autoUpdater)
});
