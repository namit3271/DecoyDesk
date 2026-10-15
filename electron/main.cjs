const { app, BrowserWindow, session } = require('electron')
const path = require('path')
const {
  registerPrivilegedScheme,
  registerProtocolHandler,
} = require('./app-protocol.cjs')
const { isAllowedNavigation } = require('./navigation-policy.cjs')

registerPrivilegedScheme()

const DEV_URL = process.env.DECOYDESK_CLIENT_URL || 'http://localhost:5173'
const USE_DIST_BUILD = process.env.DECOYDESK_USE_DIST === 'true'
const DEBUG_MODE = process.env.DECOYDESK_DEBUG === 'true'

// Never expose Chrome DevTools Protocol on a packaged release, even if a
// developer environment variable was accidentally inherited by the process.
if (DEBUG_MODE && !app.isPackaged) {
  app.commandLine.appendSwitch(
    'remote-debugging-port',
    process.env.DECOYDESK_REMOTE_DEBUG_PORT || '9222'
  )
}



function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#1d2a21',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, {
      packaged: app.isPackaged,
      useDistBuild: USE_DIST_BUILD,
      devUrl: DEV_URL,
    })) {
      event.preventDefault()
    }
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  if (app.isPackaged || USE_DIST_BUILD) {
    window.loadURL('decoydesk://app/index.html')
  } else {
    window.loadURL(DEV_URL)
  }
}

app.whenReady().then(async () => {
  // The app has no need for camera, microphone, geolocation, notifications or
  // other browser permissions. Deny by default rather than prompting users.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)

  await registerProtocolHandler()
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
