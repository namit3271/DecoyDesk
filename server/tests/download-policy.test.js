const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function createAdmin() {
  const password = 'DownloadPolicy_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'download_policy_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'ADMIN',
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password })

  expect(login.status).toBe(200)

  return {
    user,
    sessionId: login.body.session.id,
    auth: { Authorization: 'Bearer ' + login.body.token },
  }
}

afterAll(() => {
  db.close()
})

test('ADMIN download that triggers DECEPTION returns the paired decoy asset before response generation', async () => {
  const account = await createAdmin()

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)

    expect(workspace.status).toBe(200)

    const assets = workspace.body.assets
    const burstAssets = assets.filter(
      (asset) => !['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    )
    expect(burstAssets.length).toBeGreaterThanOrEqual(3)

    // Begin in MONITORED mode so three ordinary distinct downloads cross the
    // DOWNLOAD_BURST risk threshold and exercise the same-request decoy path.
    db.prepare(
      "UPDATE sessions SET risk_score = 30, risk_level = 'MEDIUM', mode = 'MONITORED' WHERE id = ?"
    ).run(account.sessionId)

    const sequence = burstAssets.slice(0, 3)
    let lastResponse

    for (const asset of sequence) {
      lastResponse = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(account.auth)

      expect(lastResponse.status).toBe(201)
      expect(lastResponse.body.download.completed).toBe(true)
    }

    const finalSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)

    expect(finalSession.risk_level).toBe('HIGH')
    expect(finalSession.mode).toBe('DECEPTION')
    expect(lastResponse.body.asset.workspace_type).toBe('DECOY')

    const decisions = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_DECISION' ORDER BY id"
      )
      .all(account.sessionId)
    const finalDecision = JSON.parse(
      decisions[decisions.length - 1].details_json
    )

    expect(finalDecision.decision).toBe('ALLOW_DECOY')
    expect(finalDecision.deliveredWorkspaceType).toBe('DECOY')
    expect(finalDecision.mode).toBe('DECEPTION')
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('download is denied when DECEPTION policy is active but no paired decoy asset exists', async () => {
  const account = await createAdmin()
  const assetId = 'custom-no-decoy-' + crypto.randomUUID()

  try {
    db.prepare(
      'INSERT INTO assets (id, name, type, sensitivity, workspace_type, data_reference) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      assetId,
      'Custom_Restricted_Record_' +
        crypto.randomBytes(4).toString('hex') +
        '.txt',
      'TEXT',
      'HIGH',
      'NORMAL',
      'synthetic://custom-restricted-record'
    )

    db.prepare(
      "UPDATE sessions SET risk_score = 40, risk_level = 'MEDIUM', mode = 'MONITORED' WHERE id = ?"
    ).run(account.sessionId)

    const response = await request(app)
      .post('/api/workspace/assets/' + assetId + '/download')
      .set(account.auth)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('DECEPTION_COPY_UNAVAILABLE')

    const finalSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(finalSession.risk_level).toBe('HIGH')
    expect(finalSession.mode).toBe('DECEPTION')

    const blockedAudit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(blockedAudit).toBeTruthy()

    const details = JSON.parse(blockedAudit.details_json)
    expect(details.reason).toBe('DECOY_COPY_UNAVAILABLE')
    expect(details.deliveredWorkspaceType).toBeNull()
  } finally {
    db.prepare('DELETE FROM assets WHERE id = ?').run(assetId)
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('HIGH risk downloads fail closed if an edited policy does not move the session into DECEPTION', async () => {
  const account = await createAdmin()
  const highPolicy = db
    .prepare(
      "SELECT is_enabled FROM policies WHERE name = 'DECEPTION_HIGH_RISK'"
    )
    .get()

  try {
    db.prepare(
      "UPDATE policies SET is_enabled = 0 WHERE name = 'DECEPTION_HIGH_RISK'"
    ).run()
    db.prepare(
      "UPDATE sessions SET risk_score = 40, risk_level = 'MEDIUM', mode = 'MONITORED' WHERE id = ?"
    ).run(account.sessionId)

    const workspace = await request(app).get('/api/workspace').set(account.auth)
    const sensitive = workspace.body.assets.find((asset) =>
      ['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    )
    expect(sensitive).toBeTruthy()

    const response = await request(app)
      .post('/api/workspace/assets/' + sensitive.id + '/download')
      .set(account.auth)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('HIGH_RISK_POLICY_MISMATCH')

    const finalSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(finalSession.risk_level).toBe('HIGH')
    expect(finalSession.mode).toBe('MONITORED')

    const blockedAudit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(JSON.parse(blockedAudit.details_json).reason).toBe(
      'HIGH_RISK_POLICY_MISMATCH'
    )
  } finally {
    if (highPolicy) {
      db.prepare(
        "UPDATE policies SET is_enabled = ? WHERE name = 'DECEPTION_HIGH_RISK'"
      ).run(highPolicy.is_enabled)
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('first sensitive and subsequent file downloads are blocked in MONITORED mode', async () => {
  const password = 'SensitiveDownload_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'sensitive_download_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'USER',
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password })

  expect(login.status).toBe(200)

  const auth = { Authorization: 'Bearer ' + login.body.token }

  try {
    const workspace = await request(app).get('/api/workspace').set(auth)
    expect(workspace.status).toBe(200)

    // USER catalog responses intentionally omit sensitivity metadata; select
    // a known HIGH-sensitivity public catalog asset without exposing that field.
    const sensitive = workspace.body.assets.find(
      (asset) => asset.name === 'Payroll.xlsx'
    )
    expect(sensitive).toBeTruthy()

    const response = await request(app)
      .post('/api/workspace/assets/' + sensitive.id + '/download')
      .set(auth)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('MONITORED_DOWNLOAD_BLOCKED')
    expect(response.body.download).toBeUndefined()

    const mediumAsset = workspace.body.assets.find(
      (asset) => asset.name === 'Project_Report.pdf'
    )
    expect(mediumAsset).toBeTruthy()

    const repeatedDownload = await request(app)
      .post('/api/workspace/assets/' + mediumAsset.id + '/download')
      .set(auth)

    expect(repeatedDownload.status).toBe(201)
    expect(repeatedDownload.body.download.completed).toBe(true)

    const finalSession = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(login.body.session.id)
    expect(finalSession.risk_level).toBe('MEDIUM')
    expect(finalSession.mode).toBe('MONITORED')

    const blockedAudit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
      )
      .get(login.body.session.id)
    expect(blockedAudit).toBeTruthy()

    const details = JSON.parse(blockedAudit.details_json)
    expect(details.reason).toBe('MONITORED_SENSITIVE_DOWNLOAD')
    expect(details.deliveredWorkspaceType).toBeNull()

    const downloadEvents = db
      .prepare(
        "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_DOWNLOAD'"
      )
      .get(login.body.session.id)
    expect(downloadEvents.count).toBe(2)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('DOWNLOAD_BURST blocks the triggering export and subsequent exports while risk remains MONITORED', async () => {
  const account = await createAdmin()

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)
    expect(workspace.status).toBe(200)

    const burstAssets = workspace.body.assets.filter(
      (asset) => !['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    )
    expect(burstAssets.length).toBeGreaterThanOrEqual(4)

    for (const asset of burstAssets.slice(0, 2)) {
      const response = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(account.auth)

      expect(response.status).toBe(201)
      expect(response.body.download.completed).toBe(true)
      expect(response.body.asset.workspace_type).toBe('NORMAL')
    }

    const triggerAsset = burstAssets[2]
    const triggeringDownload = await request(app)
      .post('/api/workspace/assets/' + triggerAsset.id + '/download')
      .set(account.auth)

    expect(triggeringDownload.status).toBe(403)
    expect(triggeringDownload.body.code).toBe('MONITORED_DOWNLOAD_BLOCKED')
    expect(triggeringDownload.body.download).toBeUndefined()

    const session = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(session.risk_level).toBe('MEDIUM')
    expect(session.mode).toBe('MONITORED')

    const followUp = await request(app)
      .post('/api/workspace/assets/' + burstAssets[3].id + '/download')
      .set(account.auth)

    expect(followUp.status).toBe(403)
    expect(followUp.body.code).toBe('MONITORED_DOWNLOAD_BLOCKED')
    expect(followUp.body.download).toBeUndefined()

    const blockedAudit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(blockedAudit).toBeTruthy()

    const details = JSON.parse(blockedAudit.details_json)
    expect(details.reason).toBe('MONITORED_DOWNLOAD_BURST')
    expect(details.triggeringRule).toBe('DOWNLOAD_BURST')
    expect(details.deliveredAssetId).toBeNull()
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})
