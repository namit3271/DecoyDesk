const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function createAccount(role = 'USER') {
  const password = 'WorkspaceAccess_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'workspace_access_' + crypto.randomBytes(6).toString('hex'),
    password,
    role,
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

test('direct USER preview records a view event and returns sanitized content', async () => {
  const account = await createAccount('USER')

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)
    const asset = workspace.body.assets.find(
      (item) => item.name === 'Project_Report.pdf'
    )
    expect(asset).toBeTruthy()

    const before = db
      .prepare(
        "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_VIEW'"
      )
      .get(account.sessionId).count

    const response = await request(app)
      .get('/api/workspace/assets/' + encodeURIComponent(asset.id))
      .set(account.auth)

    expect(response.status).toBe(200)
    expect(response.body.preview.format).toBe('DOCUMENT')
    expect(response.body.preview.banner).toBeUndefined()
    expect(response.body.asset).not.toHaveProperty('workspace_type')

    const after = db
      .prepare(
        "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_VIEW'"
      )
      .get(account.sessionId).count
    expect(after).toBe(before + 1)

    const decision = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_VIEW_POLICY_DECISION' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(decision).toBeTruthy()
    expect(JSON.parse(decision.details_json).decision).toBe('ALLOW_NORMAL')
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('ADMIN receives the paired DECOY copy when its open action triggers DECEPTION', async () => {
  const account = await createAccount('ADMIN')

  try {
    db.prepare(
      "UPDATE sessions SET risk_score = 5, risk_level = 'LOW', mode = 'NORMAL' WHERE id = ?"
    ).run(account.sessionId)

    const assets = db
      .prepare(
        "SELECT id, name, type, sensitivity FROM assets WHERE workspace_type = 'NORMAL' AND is_active = 1 AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY name LIMIT 5"
      )
      .all()
    expect(assets).toHaveLength(5)

    let finalResponse
    for (const asset of assets) {
      finalResponse = await request(app)
        .post('/api/workspace/assets/' + encodeURIComponent(asset.id) + '/open')
        .set(account.auth)
      expect(finalResponse.status).toBe(201)
    }

    const session = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(session.risk_level).toBe('HIGH')
    expect(session.mode).toBe('DECEPTION')
    expect(finalResponse.body.asset.workspace_type).toBe('DECOY')
    expect(finalResponse.body.preview.banner).toMatch(/DECOY RESOURCE/)

    const audit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_VIEW_POLICY_DECISION' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(JSON.parse(audit.details_json)).toEqual(
      expect.objectContaining({
        decision: 'ALLOW_DECOY',
        requestedWorkspaceType: 'NORMAL',
        deliveredWorkspaceType: 'DECOY',
        mode: 'DECEPTION',
      })
    )
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('direct GET preview also returns the DECOY copy on the same request that triggers DECEPTION', async () => {
  const account = await createAccount('ADMIN')

  try {
    db.prepare(
      "UPDATE sessions SET risk_score = 5, risk_level = 'LOW', mode = 'NORMAL' WHERE id = ?"
    ).run(account.sessionId)

    const assets = db
      .prepare(
        "SELECT id, name FROM assets WHERE workspace_type = 'NORMAL' AND is_active = 1 AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY name LIMIT 5"
      )
      .all()
    expect(assets).toHaveLength(5)

    let finalResponse
    for (const asset of assets) {
      finalResponse = await request(app)
        .get('/api/workspace/assets/' + encodeURIComponent(asset.id))
        .set(account.auth)
      expect(finalResponse.status).toBe(200)
    }

    const session = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(session.risk_level).toBe('HIGH')
    expect(session.mode).toBe('DECEPTION')
    expect(finalResponse.body.asset.workspace_type).toBe('DECOY')
    expect(finalResponse.body.preview.banner).toMatch(/DECOY RESOURCE/)

    const audit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_VIEW_POLICY_DECISION' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(JSON.parse(audit.details_json)).toEqual(
      expect.objectContaining({
        decision: 'ALLOW_DECOY',
        requestedWorkspaceType: 'NORMAL',
        deliveredWorkspaceType: 'DECOY',
        mode: 'DECEPTION',
      })
    )
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('view/open fails closed if the DECEPTION policy has no paired decoy', async () => {
  const account = await createAccount('ADMIN')
  const assetId = 'custom-view-no-decoy-' + crypto.randomUUID()
  const otherSensitiveAssets = db
    .prepare(
      "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND is_active = 1 AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY name LIMIT 4"
    )
    .all()

  try {
    db.prepare(
      'INSERT INTO assets (id, name, type, sensitivity, workspace_type, data_reference) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      assetId,
      'Custom_View_Restricted_' +
        crypto.randomBytes(4).toString('hex') +
        '.txt',
      'TEXT',
      'HIGH',
      'NORMAL',
      'synthetic://custom-view-restricted'
    )
    db.prepare(
      "UPDATE sessions SET risk_score = 5, risk_level = 'LOW', mode = 'NORMAL' WHERE id = ?"
    ).run(account.sessionId)

    const insertEvent = db.prepare(
      "INSERT INTO events (session_id, event_type, action, asset_id, source, risk_impact, details_json) VALUES (?, 'ASSET_VIEW', 'VIEW_ASSET', ?, 'workspace', 0, '{}')"
    )
    for (const item of otherSensitiveAssets)
      insertEvent.run(account.sessionId, item.id)

    const response = await request(app)
      .post('/api/workspace/assets/' + encodeURIComponent(assetId) + '/open')
      .set(account.auth)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('DECEPTION_COPY_UNAVAILABLE')
    expect(response.body.preview).toBeUndefined()

    const finalSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(account.sessionId)
    expect(finalSession.risk_level).toBe('HIGH')
    expect(finalSession.mode).toBe('DECEPTION')
    const audit = db
      .prepare(
        "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_VIEW_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
      )
      .get(account.sessionId)
    expect(JSON.parse(audit.details_json).reason).toBe(
      'DECEPTION_COPY_UNAVAILABLE'
    )
  } finally {
    db.prepare('DELETE FROM assets WHERE id = ?').run(assetId)
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

test('HIGH risk outside DECEPTION blocks preview and does not return content', async () => {
  const account = await createAccount('USER')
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
      "UPDATE sessions SET risk_score = 65, risk_level = 'HIGH', mode = 'MONITORED' WHERE id = ?"
    ).run(account.sessionId)

    const workspace = await request(app).get('/api/workspace').set(account.auth)
    const asset = workspace.body.assets.find(
      (item) => item.name === 'Project_Report.pdf'
    )
    const response = await request(app)
      .get('/api/workspace/assets/' + encodeURIComponent(asset.id))
      .set(account.auth)

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('HIGH_RISK_POLICY_MISMATCH')
    expect(response.body.preview).toBeUndefined()
  } finally {
    if (highPolicy) {
      db.prepare(
        "UPDATE policies SET is_enabled = ? WHERE name = 'DECEPTION_HIGH_RISK'"
      ).run(highPolicy.is_enabled)
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})
