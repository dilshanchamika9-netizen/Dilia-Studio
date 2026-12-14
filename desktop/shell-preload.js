// Side bar and title bar bridge: ask for one of the fixed targets, hear which page is open, open search in the page, report the theme.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('diliaShell', {
  go: id => ipcRenderer.send('dilia-go', String(id)),
  search: () => ipcRenderer.send('dilia-search'),
  theme: dark => ipcRenderer.send('dilia-theme', !!dark),
  onActive(cb) { if (typeof cb === 'function') ipcRenderer.on('dilia-active', (_e, id) => cb(String(id))); }
});
