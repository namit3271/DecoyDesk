const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('decoyDesk', Object.freeze({
  desktop: true,
  name: 'DecoyDesk',
}))
