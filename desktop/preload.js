const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('focusOverlay', {
  getSession: () => ipcRenderer.invoke('focus:get-session'),
  hide: () => ipcRenderer.send('focus:hide-overlay'),
  onSessionUpdated: (listener) => {
    const handler = (_event, session) => listener(session)
    ipcRenderer.on('focus-session-updated', handler)
    return () => ipcRenderer.removeListener('focus-session-updated', handler)
  },
})
