const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(user) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password: user.testPassword })
  return response
}

describe('Admin synthetic asset preview', () => {
  let admin
  let token

  beforeAll(async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    admin = await createUser({
      username: 'mfa_preview_' + crypto.randomBytes(5).toString('hex'),
      password,
      role: 'ADMIN',
    })
    admin.testPassword = password
    const signedIn = await login(admin)
    expect(signedIn.status).toBe(200)
    token = signedIn.body.token
  })

  afterAll(() => {
    if (admin) db.prepare('DELETE FROM users WHERE id = ?').run(admin.id)
    db.close()
  })

  test('ADMIN can preview active NORMAL and DECOY synthetic assets without opening a user session', async () => {
    const assets = db
      .prepare(
        "SELECT id, name, workspace_type FROM assets WHERE is_active = 1 AND workspace_type IN ('NORMAL', 'DECOY') ORDER BY workspace_type, name"
      )
      .all()
    const normal = assets.find((asset) => asset.workspace_type === 'NORMAL')
    const decoy = assets.find((asset) => asset.workspace_type === 'DECOY')
    expect(normal).toBeTruthy()
    expect(decoy).toBeTruthy()

    const [normalResponse, decoyResponse] = await Promise.all([
      request(app)
        .get('/api/admin/assets/' + encodeURIComponent(normal.id) + '/preview')
        .set('Authorization', 'Bearer ' + token),
      request(app)
        .get('/api/admin/assets/' + encodeURIComponent(decoy.id) + '/preview')
        .set('Authorization', 'Bearer ' + token),
    ])

    expect(normalResponse.status).toBe(200)
    expect(normalResponse.body.synthetic).toBe(true)
    expect(normalResponse.body.asset.workspace_type).toBe('NORMAL')
    expect(normalResponse.body.preview.banner).toMatch(/NORMAL RESOURCE/)
    expect(normalResponse.body.preview.format).toBeTruthy()
    expect(decoyResponse.status).toBe(200)
    expect(decoyResponse.body.synthetic).toBe(true)
    expect(decoyResponse.body.asset.workspace_type).toBe('DECOY')
    expect(decoyResponse.body.preview.banner).toMatch(/DECOY RESOURCE/)
    expect(decoyResponse.body.preview.format).toBeTruthy()

    // Regression: the Employee_List spreadsheet endpoint must return rows for the modal.
    const employeeAsset = assets.find(
      (asset) =>
        asset.name === 'Employee_List.xlsx' && asset.workspace_type === 'DECOY'
    )
    expect(employeeAsset).toBeTruthy()
    const employeeResponse = await request(app)
      .get(
        '/api/admin/assets/' +
          encodeURIComponent(employeeAsset.id) +
          '/preview?name=Employee_List.xlsx&workspaceType=DECOY&type=SPREADSHEET'
      )
      .set('Authorization', 'Bearer ' + token)
    expect(employeeResponse.status).toBe(200)
    expect(employeeResponse.body.preview.format).toBe('SPREADSHEET')
    expect(employeeResponse.body.preview.columns.length).toBeGreaterThan(0)
    expect(employeeResponse.body.preview.rows.length).toBeGreaterThan(0)

    const audit = db
      .prepare(
        "SELECT COUNT(*) AS count FROM audit_logs WHERE user_id = ? AND action = 'ADMIN_SYNTHETIC_ASSET_PREVIEWED'"
      )
      .get(admin.id)
    expect(audit.count).toBeGreaterThanOrEqual(2)
  })

  test('high-risk or monitored ADMIN sessions cannot use governance preview to bypass workspace policy', async () => {
    const normal = db
      .prepare(
        "SELECT id FROM assets WHERE is_active = 1 AND workspace_type = 'NORMAL' ORDER BY name LIMIT 1"
      )
      .get()
    expect(normal).toBeTruthy()

    const sessionId = db
      .prepare(
        "SELECT id FROM sessions WHERE user_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1"
      )
      .get(admin.id).id

    try {
      db.prepare(
        "UPDATE sessions SET risk_score = 35, risk_level = 'MEDIUM', mode = 'MONITORED' WHERE id = ?"
      ).run(sessionId)

      const denied = await request(app)
        .get('/api/admin/assets/' + encodeURIComponent(normal.id) + '/preview')
        .set('Authorization', 'Bearer ' + token)

      expect(denied.status).toBe(403)
      expect(denied.body.preview).toBeUndefined()
      expect(denied.body.message).toMatch(/LOW-risk NORMAL session/i)
    } finally {
      db.prepare(
        "UPDATE sessions SET risk_score = 5, risk_level = 'LOW', mode = 'NORMAL' WHERE id = ?"
      ).run(sessionId)
    }
  })

  test('non-admins cannot access the admin asset preview endpoint', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: 'mfa_preview_user_' + crypto.randomBytes(5).toString('hex'),
      password,
      role: 'USER',
    })

    try {
      const signedIn = await request(app).post('/api/auth/login').send({
        username: user.username,
        password,
      })
      const asset = db
        .prepare(
          "SELECT id FROM assets WHERE is_active = 1 AND workspace_type = 'DECOY' LIMIT 1"
        )
        .get()
      const denied = await request(app)
        .get('/api/admin/assets/' + encodeURIComponent(asset.id) + '/preview')
        .set('Authorization', 'Bearer ' + signedIn.body.token)

      expect(denied.status).toBe(403)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })
})
