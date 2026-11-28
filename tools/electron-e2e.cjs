const { app, BrowserWindow } = require('electron')
const {
  registerPrivilegedScheme,
  registerProtocolHandler,
} = require('../electron/app-protocol.cjs')
registerPrivilegedScheme()
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const crypto = require('crypto')

// Load the app's environment without adding dependencies to the E2E runner.
const ROOT = path.resolve(__dirname, '..')
const serverEnv = path.join(ROOT, 'server', '.env')
if (fs.existsSync(serverEnv)) {
  for (const line of fs.readFileSync(serverEnv, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/)
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  }
}
const E2E_USER_DATA = path.join(ROOT, 'tools', '.e2e-user-data')
const E2E_ARTIFACTS = path.join(ROOT, 'tools', 'e2e-artifacts')
fs.mkdirSync(E2E_USER_DATA, { recursive: true })
fs.mkdirSync(E2E_ARTIFACTS, { recursive: true })

// Use a disposable, isolated DB so E2E authentication state never touches the demo DB.
process.env.DECOYDESK_DB_PATH = path.join(E2E_USER_DATA, 'e2e-test.db')
process.env.NODE_ENV = 'test'
process.env.PORT = String(Number(process.env.E2E_PORT) || 5187)
process.env.JWT_SECRET =
  'decoydesk-e2e-only-jwt-secret-do-not-use-in-production'
process.env.TOTP_ENCRYPTION_KEY =
  'decoydesk-e2e-only-totp-key-do-not-use-in-production'
process.env.ENABLE_ADMIN_MFA_IN_TESTS = '0'
process.env.E2E_AUTH_RATE_LIMIT = '10000'
const { createUser } = require('../server/src/services/authService')
const db = require('../server/src/db/init')

const PORT = Number(process.env.E2E_PORT) || 5187
const BASE_URL = 'http://127.0.0.1:' + PORT
process.env.DECOYDESK_API_URL = BASE_URL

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

  for (const role of ['USER', 'ADMIN']) {
    const user = await createUser({
      username: unique('demo_' + role.toLowerCase()),
      password,
      role,
    })
    users.push({ ...user, password, intendedRole: role })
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
        DECOYDESK_DB_PATH: process.env.DECOYDESK_DB_PATH,
        JWT_SECRET: process.env.JWT_SECRET,
        TOTP_ENCRYPTION_KEY: process.env.TOTP_ENCRYPTION_KEY,
        ENABLE_ADMIN_MFA_IN_TESTS: '0',
        E2E_AUTH_RATE_LIMIT: '10000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  )

  backend.stdout.on('data', (data) => process.stdout.write('[backend] ' + data))
  backend.stderr.on('data', (data) =>
    process.stderr.write('[backend:err] ' + data)
  )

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

  window.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL) => {
      rendererErrors.push(
        'did-fail-load ' +
          errorCode +
          ' ' +
          errorDescription +
          ' ' +
          validatedURL
      )
    }
  )

  await window.loadURL('decoydesk://app/index.html')

  await window.webContents.executeJavaScript(
    `
    window.__decoyDeskRuntimeErrors = []
    window.addEventListener('error', (event) => {
      window.__decoyDeskRuntimeErrors.push(event.message || 'window error')
    })
    window.addEventListener('unhandledrejection', (event) => {
      window.__decoyDeskRuntimeErrors.push(
        String(event.reason || 'unhandled rejection')
      )
    })
  `,
    true
  )

  const rendererLocation = await window.webContents.executeJavaScript(
    '({ href: window.location.href, origin: window.location.origin })',
    true
  )
  const healthProbe = await window.webContents.executeJavaScript(
    `fetch('/api/health')
      .then(async (response) => ({ status: response.status, body: await response.text() }))
      .catch((error) => ({ error: error.message }))`,
    true
  )
  console.log('E2E_RENDERER_LOCATION=' + JSON.stringify(rendererLocation))
  console.log('E2E_API_HEALTH_PROBE=' + JSON.stringify(healthProbe))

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

async function waitForCondition(
  window,
  expression,
  description,
  timeoutMs = 8000
) {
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

  await window.webContents.executeJavaScript(
    `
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
  `,
    true
  )

  if (user.role === 'ADMIN') {
    await waitForCondition(
      window,
      'Boolean(document.body && (document.body.innerText.includes("Administrator setup required") || document.body.innerText.includes("Command Center")))',
      'ADMIN authentication response'
    )
    const adminLoginBody = await window.webContents.executeJavaScript(
      'document.body && document.body.innerText || ""',
      true
    )

    // E2E disables enrollment MFA explicitly; accept direct ADMIN sign-in in that test configuration.
    if (adminLoginBody.includes('Administrator setup required')) {
      const bootstrapKey = process.env.ADMIN_MFA_SETUP_KEY
      assert(
        bootstrapKey,
        'ADMIN_MFA_SETUP_KEY is required for ADMIN E2E login'
      )
      await window.webContents.executeJavaScript(
        `
      (() => {
        const inputs = Array.from(document.querySelectorAll('input'))
        const key = inputs.find((input) => input.type === 'password' && input.autocomplete !== 'current-password')
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(key, ${JSON.stringify(bootstrapKey)})
        key.dispatchEvent(new Event('input', { bubbles: true }))
        key.dispatchEvent(new Event('change', { bubbles: true }))
        document.querySelector('form').requestSubmit()
      })()
    `,
        true
      )
      await waitForText(window, 'Connect your authenticator')

      const secret = await window.webContents.executeJavaScript(
        `
      (() => {
        const panel = Array.from(document.querySelectorAll('code')).find((element) => /^[A-Z2-7]{20,}$/.test(element.innerText.trim()))
        return panel ? panel.innerText.trim() : ''
      })()
    `,
        true
      )
      assert(
        secret,
        'Could not read the TOTP enrollment secret from the test UI'
      )

      // Generate an authenticator code using the server's already-tested TOTP implementation.
      const {
        generateTotpCode,
      } = require('../server/src/services/adminMfaService')
      const code = generateTotpCode(secret)
      await window.webContents.executeJavaScript(
        `
      (() => {
        const input = Array.from(document.querySelectorAll('input')).find((element) => element.autocomplete === 'one-time-code')
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(input, ${JSON.stringify(code)})
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
        document.querySelector('form').requestSubmit()
      })()
    `,
        true
      )
    }
  }

  await waitForText(
    window,
    user.role === 'USER' ? 'Personal workspace' : 'Command Center'
  )
}

async function clickButton(window, text) {
  const clicked = await window.webContents.executeJavaScript(
    `
    (() => {
      const element = Array.from(document.querySelectorAll('button')).find(
        (button) => button.innerText.includes(${JSON.stringify(text)})
      )
      if (!element) return false
      element.click()
      return true
    })()
  `,
    true
  )

  assert(clicked, 'Could not find button: ' + text)
}

async function assertRoleNavigation(window, role) {
  const body = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )
  const visible = body.toLowerCase()

  if (role === 'USER') {
    assert(
      visible.includes('personal workspace'),
      'USER workspace heading missing'
    )
    assert(visible.includes('your files'), 'USER file area missing')
    assert(visible.includes('sign out'), 'USER sign-out control missing')
    assert(visible.includes('open'), 'USER file-open control missing')
    assert(!visible.includes('risk score'), 'USER can see risk telemetry')
    assert(!visible.includes('open alerts'), 'USER can see alert telemetry')
    assert(!visible.includes('security guide'), 'USER can see security guide')
    assert(
      !visible.includes('administration'),
      'USER can see administration navigation'
    )
    assert(
      !visible.includes('session monitor'),
      'USER can see session monitor navigation'
    )
  }

  if (role === 'ADMIN') {
    assert(body.includes('Command Center'), 'ADMIN command center missing')
    assert(
      body.includes('Administration'),
      'ADMIN administration navigation missing'
    )
    assert(body.includes('Session Monitor'), 'ADMIN session monitor missing')
    assert(body.includes('Security Center'), 'ADMIN security center missing')
    assert(!body.includes('My Dashboard'), 'ADMIN can see USER navigation')
  }
}

async function readUserFileNames(window) {
  return window.webContents.executeJavaScript(
    'Array.from(document.querySelectorAll(".user-workspace-root article.group h3")).map((heading) => heading.innerText.trim())',
    true
  )
}

async function openUserFileAndClose(window, fileName) {
  const opened = await window.webContents.executeJavaScript(
    `
    (() => {
      const cards = Array.from(document.querySelectorAll('.user-workspace-root article.group'))
      const card = cards.find((item) => item.querySelector('h3')?.innerText.trim() === ${JSON.stringify(fileName)})
      const button = card && Array.from(card.querySelectorAll('button')).find((item) => item.innerText.trim().startsWith('Open'))
      if (!button) return false
      button.click()
      return true
    })()
  `,
    true
  )

  assert(opened, 'USER could not open catalog file: ' + fileName)
  await waitForText(window, 'Close')
  await clickButton(window, 'Close')
  await waitForCondition(
    window,
    '!document.querySelector(".fixed.inset-0")',
    'USER preview closes for ' + fileName
  )
  await waitForCondition(
    window,
    'document.querySelectorAll(".user-workspace-root article.group").length === 17',
    'USER catalog remains at 17 file cards'
  )
}

async function runUserFlow(window, user) {
  await login(window, user)
  await assertRoleNavigation(window, 'USER')

  await waitForText(window, 'Your files')
  await waitForText(window, 'Open')
  await waitForText(window, 'Download')

  const initialFileNames = await readUserFileNames(window)
  assert(
    initialFileNames.length === 17,
    'USER catalog count mismatch: ' + initialFileNames.length
  )
  assert(
    new Set(initialFileNames).size === 17,
    'USER catalog has duplicate names'
  )

  await clickButton(window, 'Open')
  await waitForText(window, 'Close')
  await captureScreenshot(window, 'e2e-user-file-view.png')
  const body = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )

  assert(
    !body.includes('DECOY RESOURCE') &&
      !body.includes('MONITORED') &&
      !body.includes('TRAP'),
    'USER file viewer leaked internal deception markers'
  )
  const previewEvidence = await window.webContents.executeJavaScript(
    '(() => { const modal = document.querySelector(".fixed.inset-0"); if (!modal) return { modal: false }; return { modal: true, table: Boolean(modal.querySelector("table")), pre: Boolean(modal.querySelector("pre")), text: Boolean(modal.querySelector("p, td, th, h2")) && modal.innerText.trim().length > 80, bodyLength: modal.innerText.trim().length }; })()',
    true
  )

  assert(
    previewEvidence.modal &&
      (previewEvidence.table || previewEvidence.pre || previewEvidence.text),
    'USER file viewer did not render a readable preview: ' +
      JSON.stringify(previewEvidence)
  )

  await clickButton(window, 'Close')
  await waitForCondition(
    window,
    '!document.querySelector(".fixed.inset-0")',
    'first USER file preview closes'
  )
  await waitForCondition(
    window,
    'document.querySelectorAll(".user-workspace-root article.group").length === 17',
    'initial USER catalog contains 17 file cards'
  )

  for (const name of [
    'API_Configuration.txt',
    'Credentials.txt',
    'Backup_Documents.zip',
    'Backup_Manifest.zip',
  ]) {
    await openUserFileAndClose(window, name)
  }

  const finalFileNames = await readUserFileNames(window)
  assert(
    JSON.stringify(finalFileNames) === JSON.stringify(initialFileNames),
    'USER catalog changed names or ordering after the deception policy switch'
  )
  const userSession = db
    .prepare(
      "SELECT mode FROM sessions WHERE user_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1"
    )
    .get(user.id)
  assert(
    userSession?.mode === 'DECEPTION',
    'Five sensitive USER file views did not trigger deception mode'
  )
  await captureScreenshot(window, 'e2e-user-workspace-after-deception.png')
  console.log('E2E_USER_CATALOG_STABLE=PASS count=' + finalFileNames.length)
  console.log('E2E_USER=PASS')
}

async function runAdminOperationsFlow(window, user) {
  await login(window, user)
  await assertRoleNavigation(window, 'ADMIN')
  await waitForText(window, 'Latest security alerts')
  await waitForText(window, 'Live risk distribution')

  const dashboardCheck = await window.webContents.executeJavaScript(
    `(() => {
      const body = document.body?.innerText || ''
      const metrics = ['Active sessions', 'Open alerts', 'High-risk sessions', 'Detections · 24h']
      return {
        metricLabels: metrics.filter((label) => body.includes(label)),
        alertPanel: body.includes('Latest security alerts'),
        riskPanel: body.includes('Live risk distribution'),
        removedLegacySections: !body.includes('Risk movement') && !body.includes('Most frequent findings'),
      }
    })()`,
    true
  )
  assert(
    dashboardCheck.metricLabels.length === 4 &&
      dashboardCheck.alertPanel &&
      dashboardCheck.riskPanel &&
      dashboardCheck.removedLegacySections,
    'Administrator dashboard layout does not match the lean operations design: ' +
      JSON.stringify(dashboardCheck)
  )
  await captureScreenshot(window, 'e2e-admin-command-center.png')
  console.log('E2E_ADMIN_DASHBOARD=PASS ' + JSON.stringify(dashboardCheck))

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

  await waitForCondition(
    window,
    'document.body && !document.body.innerText.includes("Refreshing…")',
    'Session Monitor loading completes'
  )
  const monitorBodyAfterLoad = await window.webContents.executeJavaScript(
    'document.body && document.body.innerText || ""',
    true
  )
  const actionCount = await window.webContents.executeJavaScript(
    'Array.from(document.querySelectorAll("button")).filter((button) => /Inspect|Selected/.test(button.innerText)).length',
    true
  )

  if (actionCount < 2) {
    console.log('ADMIN_ACTION_COUNT=' + actionCount)
    console.log('ADMIN_BODY=' + monitorBodyAfterLoad.slice(0, 4000))
    throw new Error('ADMIN session table does not show multiple sessions')
  }

  await clickButton(window, 'Security Center')
  await waitForText(window, 'Evidence, triage and response.')
  await waitForText(window, 'Start simulation session')
  await clickButton(window, 'Start simulation session')
  await waitForText(window, 'DecoyDesk Simulation · USER')

  await clickButton(window, 'Run complete simulation')
  await waitForText(
    window,
    'Step 3/3: decoy interaction captured in the simulation session.'
  )
  await waitForText(window, 'Why this detection fired')
  await waitForText(window, 'DECOY_ASSET_INTERACTION')

  const simulationUiCheck = await window.webContents.executeJavaScript(
    `(() => {
      const body = document.body?.innerText || ''
      return {
        simulationSessionVisible: body.includes('DecoyDesk Simulation · USER'),
        simulationBadgeVisible: body.includes('Simulation'),
        detectionRuleVisible: body.includes('DECOY_ASSET_INTERACTION'),
        detectionExplanationVisible: body.toLowerCase().includes('why this detection fired'),
        decoyExplanationVisible: body.includes('A file from the deception workspace was opened.'),
        riskContributionVisible: body.toLowerCase().includes('risk contribution'),
        sessionRiskVisible: body.toLowerCase().includes('session risk after detection'),
        linkedAlertVisible: body.toLowerCase().includes('linked alert'),
        policyResponseVisible: body.toLowerCase().includes('policy response'),
        policyTransitionVisible: body.includes('NORMAL → DECEPTION'),
        scorecardVisible: body.toLowerCase().includes('scenario outcome scorecard'),
        scorecardDetectionCheck: body.toLowerCase().includes('detection') && body.includes('30/30'),
        scorecardRiskCheck: body.toLowerCase().includes('risk') && body.includes('20/20'),
        scorecardPolicyCheck: body.toLowerCase().includes('policy') && body.includes('25/25'),
        scorecardAlertCheck: body.toLowerCase().includes('alert') && body.includes('15/15'),
        scorecardEvidenceCheck: body.toLowerCase().includes('evidence') && body.includes('10/10'),
        scorecardHonestyNote: body.toLowerCase().includes('not human analyst skill'),
        rawEvidencePreBlocks: document.querySelectorAll('pre').length,
      }
    })()`,
    true
  )
  assert(
    simulationUiCheck.simulationSessionVisible &&
      simulationUiCheck.simulationBadgeVisible &&
      simulationUiCheck.detectionRuleVisible &&
      simulationUiCheck.detectionExplanationVisible &&
      simulationUiCheck.decoyExplanationVisible &&
      simulationUiCheck.riskContributionVisible &&
      simulationUiCheck.sessionRiskVisible &&
      simulationUiCheck.linkedAlertVisible &&
      simulationUiCheck.policyResponseVisible &&
      simulationUiCheck.policyTransitionVisible &&
      simulationUiCheck.scorecardVisible &&
      simulationUiCheck.scorecardDetectionCheck &&
      simulationUiCheck.scorecardRiskCheck &&
      simulationUiCheck.scorecardPolicyCheck &&
      simulationUiCheck.scorecardAlertCheck &&
      simulationUiCheck.scorecardEvidenceCheck &&
      simulationUiCheck.scorecardHonestyNote &&
      simulationUiCheck.rawEvidencePreBlocks === 0,
    'Isolated simulation or explainable evidence UI did not render correctly: ' +
      JSON.stringify(simulationUiCheck)
  )
  await captureScreenshot(window, 'e2e-admin-scenario-scorecard.png')
  console.log(
    'E2E_SIMULATION_AND_EVIDENCE_UI=PASS ' + JSON.stringify(simulationUiCheck)
  )

  const reviewSubmitted = await window.webContents.executeJavaScript(
    `(() => {
      const outcome = Array.from(document.querySelectorAll('select')).find(
        (element) => Array.from(element.options).some((option) => option.value === 'FALSE_POSITIVE')
      )
      const note = Array.from(document.querySelectorAll('textarea')).find(
        (element) => element.placeholder === 'Explain why you selected this outcome...'
      )
      const submit = Array.from(document.querySelectorAll('button')).find(
        (element) => element.innerText.trim() === 'Record review'
      )
      if (!outcome || !note || !submit) return false

      const setValue = (element, value, prototype) => {
        const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set
        setter.call(element, value)
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }
      setValue(outcome, 'FALSE_POSITIVE', HTMLSelectElement.prototype)
      setValue(note, 'Controlled E2E review: the scenario was generated by the isolated simulator.', HTMLTextAreaElement.prototype)
      submit.click()
      return true
    })()`,
    true
  )
  assert(
    reviewSubmitted,
    'Admin could not submit an investigation review from the UI'
  )
  await waitForText(window, 'Latest review · False positive')
  await waitForText(
    window,
    'Controlled E2E review: the scenario was generated by the isolated simulator.'
  )
  const reviewUiCheck = await window.webContents.executeJavaScript(
    `(() => {
      const body = document.body?.innerText || ''
      return {
        outcomeSaved: body.toLowerCase().includes('latest review · false positive'),
        noteSaved: body.includes('Controlled E2E review: the scenario was generated by the isolated simulator.'),
        closedAlertVisible: Array.from(document.querySelectorAll('article')).some((article) => article.innerText.toLowerCase().includes('latest review · false positive') && article.innerText.includes('CLOSED')),
      }
    })()`,
    true
  )
  assert(
    reviewUiCheck.outcomeSaved &&
      reviewUiCheck.noteSaved &&
      reviewUiCheck.closedAlertVisible,
    'Admin review result did not persist in the UI: ' +
      JSON.stringify(reviewUiCheck)
  )
  console.log('E2E_ADMIN_ALERT_REVIEW_UI=PASS ' + JSON.stringify(reviewUiCheck))
  await captureScreenshot(window, 'e2e-admin-isolated-investigation-review.png')

  // Step 5 regression: the dedicated investigation page must load real API evidence,
  // expose useful correlation fields, and never render the test account password.
  await clickButton(window, 'Security Investigation')
  await waitForCondition(
    window,
    'Boolean(document.querySelector(\'input[aria-label="Search investigation evidence"]\'))',
    'Security Investigation search control'
  )
  await waitForText(window, 'Authentication & audit timeline')
  await waitForText(window, 'Related security alerts')
  await waitForText(window, 'Recent sessions')
  await waitForText(window, 'DecoyDesk Simulation')
  await waitForText(window, 'ALERT_REVIEWED')
  await waitForCondition(
    window,
    `Array.from(document.querySelectorAll('tbody tr')).some((row) => row.innerText.includes('LOGIN_SUCCESS') && row.innerText.includes(${JSON.stringify(user.username)}))`,
    'Security Investigation shows the authenticated account login event'
  )
  const investigationCheck = await window.webContents.executeJavaScript(
    `(() => {
      const body = document.body?.innerText || ''
      const headers = Array.from(document.querySelectorAll('table thead th')).map((item) => item.innerText.trim().toLowerCase())
      const search = Boolean(document.querySelector('input[aria-label="Search investigation evidence"]'))
      const simulationRows = Array.from(document.querySelectorAll('tbody tr')).filter((row) => row.innerText.includes('DecoyDesk Simulation'))
      return {
        search,
        timeline: body.includes('Authentication & audit timeline'),
        sourceIp: headers.includes('source ip'),
        outcome: headers.includes('outcome / action'),
        session: headers.includes('session'),
        alerts: body.includes('Related security alerts'),
        recentSessions: body.includes('Recent sessions'),
        simulationSessionVisible: body.includes('DecoyDesk Simulation'),
        simulationBadgeVisible: simulationRows.some((row) => row.innerText.includes('Simulation')),
        reviewAuditVisible: body.includes('ALERT_REVIEWED'),
        authenticatedAccountVisible: body.includes(${JSON.stringify(user.username)}),
        testPasswordNotRendered: !body.includes(${JSON.stringify(user.password)}),
      }
    })()`,
    true
  )
  assert(
    Object.values(investigationCheck).every(Boolean),
    'Security Investigation did not render complete, safe evidence: ' +
      JSON.stringify(investigationCheck)
  )
  await captureScreenshot(window, 'e2e-admin-security-investigation.png')
  console.log(
    'E2E_ADMIN_SECURITY_INVESTIGATION=PASS ' +
      JSON.stringify(investigationCheck)
  )
  console.log('E2E_ADMIN=PASS')
}

async function assertAdminThemeContrast(window, expectedTheme) {
  const report = await window.webContents.executeJavaScript(
    `
    (() => {
      const requestedTheme = ${JSON.stringify(expectedTheme)}
      const root = document.querySelector('[data-admin-theme]')
      if (!root || root.getAttribute('data-admin-theme') !== ${JSON.stringify(expectedTheme)}) {
        return { ok: false, reason: 'theme attribute mismatch', theme: root?.getAttribute('data-admin-theme') }
      }

      const rgb = (value) => {
        const start = value.indexOf('(')
        const end = value.indexOf(')', start + 1)
        if (start < 0 || end < 0) return null
        const channels = value.slice(start + 1, end).split(',').map(Number)
        return channels.length >= 3 && channels.slice(0, 3).every(Number.isFinite)
          ? channels.slice(0, 3)
          : null
      }
      const luminance = (color) => {
        const channels = rgb(color)
        if (!channels) return null
        const linear = channels.map((channel) => {
          const value = channel / 255
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
      }
      const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4'))
        .filter((element) => element.getClientRects().length && element.innerText.trim())
        .map((element) => {
          const style = getComputedStyle(element)
          return { text: element.innerText.trim().slice(0, 60), color: style.color, luminance: luminance(style.color) }
        })
      const unreadable = headings.filter((item) =>
        item.luminance === null ||
        (requestedTheme === 'light' ? item.luminance > 0.35 : item.luminance < 0.35)
      )
      return { ok: headings.length > 0 && unreadable.length === 0, theme: requestedTheme, headingCount: headings.length, unreadable }
    })()
  `,
    true
  )

  assert(
    report.ok,
    'ADMIN ' +
      expectedTheme +
      ' mode has low-contrast headings: ' +
      JSON.stringify(report)
  )
  console.log(
    'E2E_ADMIN_' +
      expectedTheme.toUpperCase() +
      '_CONTRAST=PASS headings=' +
      report.headingCount
  )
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

  // Wait for the async asset catalog before attempting the preview control.
  await waitForCondition(
    window,
    'Array.from(document.querySelectorAll("button")).some((button) => button.innerText.trim() === "Open file")',
    'admin asset catalog actions load'
  )
  // Regression: the admin Open file modal must render actual preview content and stay open.
  await clickButton(window, 'Open file')
  await waitForCondition(
    window,
    'Boolean(document.querySelector(\'[role="dialog"][aria-labelledby="admin-asset-preview-title"]\'))',
    'admin file preview opens'
  )
  await waitForCondition(
    window,
    'Boolean(document.querySelector(\'[role="dialog"] pre, [role="dialog"] table, [role="dialog"] article h3\'))',
    'admin preview body rendered'
  )
  const previewCheck = await window.webContents.executeJavaScript(
    `
    (() => {
      const dialog = document.querySelector('[role="dialog"][aria-labelledby="admin-asset-preview-title"]')
      if (!dialog) return { open: false }
      return {
        open: true,
        title: dialog.querySelector('#admin-asset-preview-title')?.innerText.trim() || '',
        contentLength: dialog.innerText.trim().length,
        formatBody: Boolean(dialog.querySelector('pre, table, article h3')),
      }
    })()
  `,
    true
  )
  assert(
    previewCheck.open &&
      previewCheck.title &&
      previewCheck.contentLength > 100 &&
      previewCheck.formatBody,
    'Admin file preview has no readable content: ' +
      JSON.stringify(previewCheck)
  )
  await new Promise((resolve) => setTimeout(resolve, 2500))
  await waitForCondition(
    window,
    'Boolean(document.querySelector(\'[role="dialog"][aria-labelledby="admin-asset-preview-title"]\'))',
    'admin preview persists after 2.5 seconds'
  )
  console.log('E2E_ADMIN_FILE_PREVIEW=PASS ' + JSON.stringify(previewCheck))
  await captureScreenshot(window, 'e2e-admin-console-preview.png')
  await clickButton(window, 'Close')
  console.log('E2E_ADMIN_PREVIEW_CLOSE_CLICKED')
  await waitForCondition(
    window,
    'document.querySelectorAll("[role=dialog]").length === 0',
    'admin preview closes via explicit Close button'
  )
  console.log('E2E_ADMIN_PREVIEW_CLOSED')

  await assertAdminThemeContrast(window, 'light')
  await captureScreenshot(window, 'e2e-admin-console-light.png')

  await clickButton(window, 'Dark mode')
  await waitForCondition(
    window,
    'document.querySelector("[data-admin-theme]")?.getAttribute("data-admin-theme") === "dark"',
    'Admin dashboard switches to dark mode'
  )
  await assertAdminThemeContrast(window, 'dark')
  await captureScreenshot(window, 'e2e-admin-console-dark.png')

  await clickButton(window, 'Light mode')
  await waitForCondition(
    window,
    'document.querySelector("[data-admin-theme]")?.getAttribute("data-admin-theme") === "light"',
    'Admin dashboard switches back to light mode'
  )
  await assertAdminThemeContrast(window, 'light')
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
    await registerProtocolHandler()

    const users = await createDemoUsers()
    // Load the same local bootstrap key used by the backend for first-time ADMIN enrollment.
    if (!process.env.ADMIN_MFA_SETUP_KEY) {
      const envFile = path.join(ROOT, 'server', '.env')
      if (fs.existsSync(envFile)) {
        const envLine = fs
          .readFileSync(envFile, 'utf8')
          .split(/\r?\n/)
          .find((line) => /^ADMIN_MFA_SETUP_KEY=/.test(line))
        if (envLine)
          process.env.ADMIN_MFA_SETUP_KEY = envLine
            .slice('ADMIN_MFA_SETUP_KEY='.length)
            .trim()
      }
    }
    await startBackend()

    window = await openAppWindow()
    await runUserFlow(window, users[0])
    await closeWindow(window)

    window = await openAppWindow()
    await runAdminOperationsFlow(window, users[1])
    await closeWindow(window)

    window = await openAppWindow()
    await runAdminFlow(window, users[1])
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
    setTimeout(() => process.exit(1), 100)
  }
})
