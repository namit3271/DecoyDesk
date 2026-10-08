const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const crypto = require('crypto')

const { createUser } = require('../server/src/services/authService')
const db = require('../server/src/db/init')

const ROOT = path.resolve(__dirname, '..')
const E2E_USER_DATA = path.join(ROOT, 'tools', '.e2e-user-data')
const E2E_ARTIFACTS = path.join(ROOT, 'tools', 'e2e-artifacts')
fs.mkdirSync(E2E_USER_DATA, { recursive: true })
fs.mkdirSync(E2E_ARTIFACTS, { recursive: true })
const PORT = 5000
const BASE_URL = 'http://127.0.0.1:' + PORT

let backend
const createdUserIds = []
const rendererErrors = []

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function createDemoUsers() {
  const password = 'E2E_' + crypto.randomBytes(12).toString('hex')
  const users = []

  for (const role of ['USER', 'ANALYST', 'ADMIN']) {
    const user = await createUser({
      username: unique('e2e_' + role.toLowerCase()),
      password,
      role,
    })
    users.push({ ...user, password })
    createdUserIds.push(user.id)
  }

  return users
}

async function startBackend() {
  backend = spawn(
    process.execPath,
    [path.join(ROOT, 'server', 'src', 'server.js')],
    {
      cwd: path.join(ROOT, 'server'),
      env: {
        ...process.env,
        PORT: String(PORT),
        NODE_ENV: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  )

  backend.stdout.on('data', (data) => process.stdout.write('[backend] ' + data))
  backend.stderr.on('data', (data) => process.stderr.write('[backend:err] ' + data))

  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      const response = await fetch(BASE_URL + '/api/health')
      if (response.ok) return
    } catch {
      // Backend is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error('Backend failed health check on port ' + PORT)
}

async function captureScreenshot(window, filename) {
  window.show()
  await new Promise((resolve) => setTimeout(resolve, 300))
  const image = await window.webContents.capturePage()
  fs.writeFileSync(path.join(E2E_ARTIFACTS, filename), image.toPNG())
  window.hide()
}

async function collectRuntimeErrors(window) {
  if (!window || window.isDestroyed()) return

  const errors = await window.webContents.executeJavaScript(
    'window.__decoyDeskRuntimeErrors || []',
    true
  )

  rendererErrors.push(...errors)
}

async function closeWindow(window) {
  if (window && !window.isDestroyed()) {
    await collectRuntimeErrors(window)

    await new Promise((resolve) => {
      window.once('closed', resolve)
      window.close()
    })
  }
}

async function openAppWindow() {
  const window = new BrowserWindow({
    show: false,
    width: 1440,
    height: 920,
    webPreferences: {
      preload: path.join(ROOT, 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })

  window.webContents.on('console-message', (_event, details) => {
    if ((details?.level ?? 0) >= 2) {
      rendererErrors.push(details?.message || 'Renderer console error')
    }
  })

  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    rendererErrors.push(
      'did-fail-load ' + errorCode + ' ' + errorDescription + ' ' + validatedURL
    )
  })

  await window.loadFile(path.join(ROOT, 'client', 'dist', 'index.html'))

  await window.webContents.executeJavaScript(`
    window.__decoyDeskRuntimeErrors = []
    window.addEventListener('error', (event) => {
      window.__decoyDeskRuntimeErrors.push(event.message || 'window error')
    })
    window.addEventListener('unhandledrejection', (event) => {
      window.__decoyDeskRuntimeErrors.push(
        String(event.reason || 'unhandled rejection')
      )
    })
  `, true)

  return window
}

async function waitForText(window, text, timeoutMs = 8000) {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    const visible = await window.webContents.executeJavaScript(
      'document.body && document.body.innerText || ""',
      true
    )

    if (visible.toLowerCase().includes(text.toLowerCase())) return

    await new Promise((resolve) => setTimeout(resolve, 150))
  }

  const body = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )

  throw new Error(
    'Timed out waiting for UI text: ' +
      text +
      '\\nRendered body:\\n' +
      body.slice(0, 5000)
  )
}

async function waitForCondition(window, expression, description, timeoutMs = 8000) {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    const result = await window.webContents.executeJavaScript(expression, true)

    if (result) return

    await new Promise((resolve) => setTimeout(resolve, 150))
  }

  throw new Error('Timed out waiting for UI condition: ' + description)
}

async function login(window, user) {
  await waitForText(window, 'Enter DecoyDesk')

  await window.webContents.executeJavaScript(`
    (() => {
      const inputs = Array.from(document.querySelectorAll('input'))
      const username = inputs.find((input) => input.autocomplete === 'username')
      const password = inputs.find((input) => input.autocomplete === 'current-password')
      const setValue = (element, value) => {
        const setter = Object.getOwnPropertyDescriptor(
          element instanceof HTMLInputElement
            ? HTMLInputElement.prototype
            : HTMLTextAreaElement.prototype,
          'value'
        ).set
        setter.call(element, value)
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }

      setValue(username, ${JSON.stringify(user.username)})
      setValue(password, ${JSON.stringify(user.password)})
      document.querySelector('form').requestSubmit()
    })()
  `, true)

  await waitForText(window, user.role === 'USER'
    ? 'My Dashboard'
    : user.role === 'ANALYST'
      ? 'SOC Overview'
      : 'Command Center')
}

async function clickButton(window, text) {
  const clicked = await window.webContents.executeJavaScript(`
    (() => {
      const element = Array.from(document.querySelectorAll('button')).find(
        (button) => button.innerText.includes(${JSON.stringify(text)})
      )
      if (!element) return false
      element.click()
      return true
    })()
  `, true)

  assert(clicked, 'Could not find button: ' + text)
}

async function assertRoleNavigation(window, role) {
  const body = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )

  if (role === 'USER') {
    assert(body.includes('My Dashboard'), 'USER dashboard navigation missing')
    assert(body.includes('My Workspace'), 'USER workspace navigation missing')
    assert(body.includes('Security Guide'), 'USER guide navigation missing')
    assert(!body.includes('Administration'), 'USER can see administration navigation')
    assert(!body.includes('Session Monitor'), 'USER can see session monitor navigation')
  }

  if (role === 'ANALYST') {
    assert(body.includes('SOC Overview'), 'ANALYST SOC navigation missing')
    assert(body.includes('Session Monitor'), 'ANALYST session monitor missing')
    assert(body.includes('Security Center'), 'ANALYST security center missing')
    assert(body.includes('Attack Replay'), 'ANALYST replay navigation missing')
    assert(!body.includes('Administration'), 'ANALYST can see administration navigation')
    assert(!body.includes('My Dashboard'), 'ANALYST can see USER navigation')
  }

  if (role === 'ADMIN') {
    assert(body.includes('Command Center'), 'ADMIN command center missing')
    assert(body.includes('Administration'), 'ADMIN administration navigation missing')
    assert(body.includes('Session Monitor'), 'ADMIN session monitor missing')
    assert(body.includes('Security Center'), 'ADMIN security center missing')
    assert(!body.includes('My Dashboard'), 'ADMIN can see USER navigation')
  }
}

async function runUserFlow(window, user) {
  await login(window, user)
  await assertRoleNavigation(window, 'USER')

  await window.webContents.executeJavaScript(
    'document.querySelector(\'[data-nav="workspace"]\').click(); true',
    true
  )
  await waitForText(window, 'Workspace Explorer')
  await waitForText(window, 'Open file')

  await clickButton(window, 'Open file')
  await waitForText(window, 'Close')
  await captureScreenshot(window, 'e2e-user-file-view.png')
  const body = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )

  assert(
    body.includes('SYNTHETIC TRAINING CONTENT') ||
      body.includes('Synthetic document') ||
      body.includes('Synthetic archive entry'),
    'USER file viewer did not render synthetic file content'
  )

  await clickButton(window, 'Close')
  console.log('E2E_USER=PASS')
}

async function runAnalystFlow(window, user) {
  await login(window, user)
  await assertRoleNavigation(window, 'ANALYST')

  await clickButton(window, 'Session Monitor')
  await waitForCondition(
    window,
    'Boolean(document.querySelector(\'input[placeholder*="Search user, role, risk, mode or session ID"]\'))',
    'Session Monitor search control'
  )
  await waitForText(window, user.username)

  const monitorBody = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )

  const actionCount = await window.webContents.executeJavaScript(
    'Array.from(document.querySelectorAll("button")).filter((button) => /Inspect|Selected/.test(button.innerText)).length',
    true
  )

  if (actionCount < 2) {
    console.log('ANALYST_ACTION_COUNT=' + actionCount)
    console.log('ANALYST_BODY=' + monitorBody.slice(0, 4000))
    throw new Error('ANALYST session table does not show multiple sessions')
  }

  await clickButton(window, 'Security Center')
  await waitForText(window, 'Evidence, triage and response.')
  await captureScreenshot(window, 'e2e-analyst-security.png')
  console.log('E2E_ANALYST=PASS')
}

async function runAdminFlow(window, user) {
  await login(window, user)
  await assertRoleNavigation(window, 'ADMIN')

  await clickButton(window, 'Administration')
  await waitForText(window, 'Administration Console')
  await waitForText(window, 'User accounts')
  await waitForText(window, 'Detection rules')
  await waitForText(window, 'Response policies')
  await waitForText(window, 'Administrative audit trail')
  await captureScreenshot(window, 'e2e-admin-console.png')

  console.log('E2E_ADMIN=PASS')
}

async function cleanup() {
  for (const id of createdUserIds) {
    try {
      db.prepare('DELETE FROM users WHERE id = ?').run(id)
    } catch {
      // Continue cleanup for remaining users.
    }
  }

  if (backend && !backend.killed) {
    backend.kill('SIGTERM')
  }

  db.close()
}

async function main() {
  let window

  try {
    console.log('=== DECOYDESK ELECTRON E2E ===')

    const users = await createDemoUsers()
    await startBackend()

    window = await openAppWindow()
    await runUserFlow(window, users[0])
    await closeWindow(window)

    window = await openAppWindow()
    await runAnalystFlow(window, users[1])
    await closeWindow(window)

    window = await openAppWindow()
    await runAdminFlow(window, users[2])
    await closeWindow(window)

    assert(
      rendererErrors.length === 0,
      'Renderer errors detected: ' + rendererErrors.join(' | ')
    )

    console.log('E2E_RENDERER_ERRORS=0')
    console.log('E2E_GATE=PASS')
  } finally {
    await closeWindow(window)
    await cleanup()
  }
}

app.setPath('userData', E2E_USER_DATA)
app.setPath('cache', path.join(E2E_USER_DATA, 'Cache'))

app.whenReady().then(async () => {
  try {
    await main()
    setTimeout(() => app.quit(), 250)
  } catch (error) {
    console.error('E2E_GATE=FAIL')
    console.error(error)
    setTimeout(() => app.exit(1), 100)
  }
})
