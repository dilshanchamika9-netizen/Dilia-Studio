// Dilia PDF desktop bridge. Runs isolated from the page (contextIsolation + sandbox). The page gets a small, fixed set of
// functions; it never sees file paths and can only write to files the user opened or chose in a Windows dialog.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const buf = b => (b instanceof ArrayBuffer ? b : ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : null);

contextBridge.exposeInMainWorld('diliaDesktop', {
  onOpen(cb) {                       // files opened from File Explorer, the Open dialog or the recent list
    if (typeof cb !== 'function') return;
    ipcRenderer.on('dilia-open', (_e, f) => cb({ id: String(f.id), name: String(f.name), mod: +f.mod || Date.now(), bytes: buf(f.bytes) }));
    ipcRenderer.send('dilia-ready');
  },
  onTake(cb) { if (typeof cb === 'function') ipcRenderer.once('dilia-take', (_e, word) => cb(String(word))); },          // this window was opened for a tab of another window
  newWindow: at => ipcRenderer.invoke('dilia-new-window', at && typeof at === 'object' ? { x: +at.x, y: +at.y } : null),   // a window for one tab; returns the word both pages use
  files: ids => ipcRenderer.send('dilia-files', Array.isArray(ids) ? ids.map(String) : []),
  open: () => ipcRenderer.invoke('dilia-open-dialog'),
  write: (id, bytes) => ipcRenderer.invoke('dilia-write', String(id), buf(bytes)),
  saveAs: (name, bytes) => ipcRenderer.invoke('dilia-save-as', String(name || 'document.pdf'), buf(bytes)),
  reopen: id => ipcRenderer.invoke('dilia-reopen', String(id)),
  forget: id => ipcRenderer.invoke('dilia-forget', id == null ? null : String(id)),
  printers: () => ipcRenderer.invoke('dilia-printers'),          // names of installed printers, for the print dialog
  print: o => ipcRenderer.invoke('dilia-print', o && typeof o === 'object' ? { printer: String(o.printer || ''), system: !!o.system, copies: +o.copies || 1, collate: o.collate !== false,
    color: o.color !== false, duplex: String(o.duplex || 'simplex'), landscape: !!o.landscape, w: +o.w || 0, h: +o.h || 0 } : null),   // prints this window's print view
  prefs: { get: () => ipcRenderer.invoke('dilia-prefs-get'), set: (k, v) => ipcRenderer.invoke('dilia-prefs-set', String(k), v) },   // text size and motion (only the Settings page can change them)
  dropped(file) {                    // a file dragged in from File Explorer: register its real path so Ctrl+S can save over it
    let p = '';
    try { p = webUtils.getPathForFile(file); } catch (e) { p = ''; }
    return p ? ipcRenderer.invoke('dilia-dropped', p) : Promise.resolve(null);
  }
});

// Tool pages of the Image, QR, Calc and Text kits mark their kit in the page; the side bar and title bar follow it.
{ const KIT = { Image: 'pixel', QR: 'qr', Calc: 'calc', Text: 'text' }; let last = '';
  const look = () => { const k = document.querySelector('.twfkits .twfk[aria-current=true] span:last-child'); const id = k && KIT[k.textContent.trim()]; if (id && id !== last) { last = id; ipcRenderer.send('dilia-area', id); } };
  addEventListener('DOMContentLoaded', () => { look(); new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] }); }); }
