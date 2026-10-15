const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function makeUser(role = 'ADMIN') {
  const password = 'Detect_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'detect_' + crypto.randomBytes(6).toString('hex'),
    password,
    role,
  })

  const response = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password })

  expect(response.status).toBe(200)

  return {
    user,
    sessionId: response.body.session.id,
    auth: { Authorization: 'Bearer ' + response.body.token },
  }
}

test('rapid search, sensitive download and decoy portal each create meaningful detections', async () => {
  const account = await makeUser()

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)

    expect(workspace.status).toBe(200)

    for (let index = 0; index < 4; index += 1) {
      const search = await request(app)
        .post('/api/workspace/search')
        .set(account.auth)
        .send({ query: 'Payroll' + index })

      expect(search.status).toBe(200)
    }

    const highAsset = workspace.body.assets.find((asset) =>
      ['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    )

    expect(highAsset).toBeTruthy()

    const download = await request(app)
      .post('/api/workspace/assets/' + highAsset.id + '/download')
      .set(account.auth)

    expect(download.status).toBe(201)

    const afterSignals = await request(app)
      .get('/api/dashboard')
      .set(account.auth)

    expect(afterSignals.status).toBe(200)

    const names = afterSignals.body.recentDetections.map(
      (detection) => detection.rule_name
    )

    expect(names).toContain('RAPID_ASSET_SEARCH')
    expect(names).toContain('SENSITIVE_ASSET_DOWNLOAD')

    const currentWorkspace = await request(app)
      .get('/api/workspace')
      .set(account.auth)

    expect(currentWorkspace.status).toBe(200)
    expect(currentWorkspace.body.assets.length).toBeGreaterThan(0)

    const decoySensitiveAssets = currentWorkspace.body.assets
      .filter((asset) =>
        ['MEDIUM', 'HIGH', 'CRITICAL'].includes(asset.sensitivity)
      )
      .slice(0, 5)

    expect(decoySensitiveAssets.length).toBeGreaterThan(0)

    for (const asset of decoySensitiveAssets) {
      const open = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/open')
        .set(account.auth)

      expect(open.status).toBe(201)
    }

    const decoyWorkspace = await request(app)
      .get('/api/workspace')
      .set(account.auth)

    expect(decoyWorkspace.status).toBe(200)
    expect(decoyWorkspace.body.workspaceType).toBe('DECOY')

    const portal = await request(app)
      .post('/api/workspace/decoy-portal/interact')
      .set(account.auth)

    expect(portal.status).toBe(201)
    expect(portal.body.pipeline.detections).toEqual(expect.any(Array))

    const finalDashboard = await request(app)
      .get('/api/dashboard')
      .set(account.auth)

    const finalNames = finalDashboard.body.recentDetections.map(
      (detection) => detection.rule_name
    )

    expect(finalNames).toContain('DECOY_PORTAL_INTERACTION')
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('separate download signals detect view-then-download, rapid multi-file downloads, and decoy downloads', async () => {
  const account = await makeUser('USER')

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)

    expect(workspace.status).toBe(200)
    const assetsByName = new Map(
      workspace.body.assets.map((asset) => [asset.name, asset])
    )
    const projectReport = assetsByName.get('Project_Report.pdf')
    const employeeList = assetsByName.get('Employee_List.xlsx')
    const accessLog = assetsByName.get('Access_Log.txt')
    const vendorList = assetsByName.get('Vendor_List.xlsx')
    expect(projectReport).toBeTruthy()
    expect(employeeList).toBeTruthy()
    expect(accessLog).toBeTruthy()
    expect(vendorList).toBeTruthy()

    const opened = await request(app)
      .post('/api/workspace/assets/' + projectReport.id + '/open')
      .set(account.auth)
    expect(opened.status).toBe(201)

    const firstDownload = await request(app)
      .post('/api/workspace/assets/' + projectReport.id + '/download')
      .set(account.auth)
    expect(firstDownload.status).toBe(201)
    expect(firstDownload.body.download.completed).toBe(true)

    let ruleNames = db
      .prepare('SELECT rule_name FROM detections WHERE session_id = ?')
      .all(account.sessionId)
      .map((detection) => detection.rule_name)
    expect(ruleNames).toContain('VIEW_THEN_DOWNLOAD')

    for (const asset of [employeeList, accessLog]) {
      const response = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(account.auth)
      expect(response.status).toBe(201)
      expect(response.body.download.completed).toBe(true)
    }

    ruleNames = db
      .prepare('SELECT rule_name FROM detections WHERE session_id = ?')
      .all(account.sessionId)
      .map((detection) => detection.rule_name)
    expect(ruleNames).toContain('DOWNLOAD_BURST')

    const session = db
      .prepare('SELECT mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(session.mode).toBe('DECEPTION')

    const decoyDownload = await request(app)
      .post('/api/workspace/assets/' + vendorList.id + '/download')
      .set(account.auth)
    expect(decoyDownload.status).toBe(201)
    expect(decoyDownload.body.download.completed).toBe(true)

    ruleNames = db
      .prepare('SELECT rule_name FROM detections WHERE session_id = ?')
      .all(account.sessionId)
      .map((detection) => detection.rule_name)
    expect(ruleNames).toContain('DECOY_DOWNLOAD')

    const downloadEvents = db
      .prepare(
        "SELECT event_type, action, COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_DOWNLOAD' GROUP BY event_type, action"
      )
      .all(account.sessionId)
    expect(downloadEvents).toEqual([
      { event_type: 'ASSET_DOWNLOAD', action: 'DOWNLOAD_ASSET', count: 4 },
    ])
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('composite exfiltration detection correlates multiple sensitive views and downloads', async () => {
  const account = await makeUser('USER')

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)
    expect(workspace.status).toBe(200)

    for (const name of ['Payroll.xlsx', 'Financial_Report.pdf']) {
      const asset = workspace.body.assets.find((item) => item.name === name)
      expect(asset).toBeTruthy()

      const opened = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/open')
        .set(account.auth)
      expect(opened.status).toBe(201)

      const downloaded = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(account.auth)
      expect(downloaded.status).toBe(201)
      expect(downloaded.body.download.completed).toBe(true)
    }

    const detection = db
      .prepare(
        "SELECT id, evidence_json, risk_impact FROM detections WHERE session_id = ? AND rule_name = 'EXFILTRATION_PATTERN' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(detection).toBeTruthy()
    expect(detection.risk_impact).toBe(40)

    const evidence = JSON.parse(detection.evidence_json)
    expect(evidence.distinctViewedAndDownloadedFiles).toBe(2)
    expect(evidence.assets.map((asset) => asset.assetName).sort()).toEqual([
      'Financial_Report.pdf',
      'Payroll.xlsx',
    ])

    const alert = db
      .prepare(
        'SELECT title, message, severity FROM alerts WHERE detection_id = ?'
      )
      .get(detection.id)
    expect(alert.title).toMatch(/exfiltration pattern/i)
    expect(alert.message).toMatch(/2 distinct high-sensitivity files/i)
    expect(['HIGH', 'CRITICAL']).toContain(alert.severity)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

afterAll(() => {
  db.close()
})
