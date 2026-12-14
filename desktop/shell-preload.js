// Side bar bridge: the side bar page can only ask for one of the fixed targets and hear which page is open.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('diliaShell', {
  go: id => ipcRenderer.send('dilia-go', String(id)),
  onActive(cb) { if (typeof cb === 'function') ipcRenderer.on('dilia-active', (_e, id) => cb(String(id))); }
});
