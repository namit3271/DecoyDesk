const { app, BrowserWindow } = require('electron')
const path = require('path')

const DEV_URL = process.env.DECOYDESK_CLIENT_URL || 'http://localhost:5173'
const USE_DIST_BUILD = process.env.DECOYDESK_USE_DIST === 'true'
const DEBUG_MODE = process.env.DECOYDESK_DEBUG === 'true'

if (DEBUG_MODE) {
  app.commandLine.appendSwitch(
    'remote-debugging-port',
    process.env.DECOYDESK_REMOTE_DEBUG_PORT || '9222'
  )
}

function isAllowedNavigation(url) {
  if (app.isPackaged || USE_DIST_BUILD) return url.startsWith('file://')
  return url.startsWith(DEV_URL)
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b1020',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault()
    }
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  if (app.isPackaged || USE_DIST_BUILD) {
    window.loadFile(path.join(__dirname, '..', 'client', 'dist', 'index.html'))
  } else {
    window.loadURL(DEV_URL)
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
