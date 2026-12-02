'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// English is the desktop app's default language. The website's DE/EN switch
// still works and stores the user's choice in the same key.
try {
  if (!localStorage.getItem('ps334_lang')) localStorage.setItem('ps334_lang', 'en');
} catch (_) {
  /* storage can be unavailable on first paint */
}

contextBridge.exposeInMainWorld('ps334Desktop', {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke('app:info'),
  openReportsFolder: () => ipcRenderer.invoke('reports:openFolder'),
  openAppDataFolder: () => ipcRenderer.invoke('app:openAppData'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  navigate: (route) => ipcRenderer.invoke('app:openSite', route),
});
