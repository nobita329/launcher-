/* The only door between the screens and the rest: ask by name, and hear about changes. */
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('launcher', {
    call: (name, ...args) => ipcRenderer.invoke('call', String(name), args),
    on: (name, run) => { if (['state', 'progress', 'problem', 'site', 'host', 'console'].includes(name)) ipcRenderer.on(name, (event, data) => run(data)) },
})
