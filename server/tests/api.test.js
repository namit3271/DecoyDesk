const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function login(username, password) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username, password })

  expect(response.status).toBe(200)
  expect(response.body.token).toBeTruthy()
  return response.body
}

describe('DecoyDesk API', () => {
  test('health endpoint reports database readiness', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      status: 'ok',
      message: 'DecoyDesk backend is running',
      database: 'ok',
    })
  })

  test('protected endpoint rejects missing authentication', async () => {
    const response = await request(app).get('/api/dashboard')

    expect(response.status).toBe(401)
    expect(response.body.message).toMatch(/token is required/i)
  })

  test('registration validates weak credentials', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ username: 'ab', password: 'short' })

    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/between 3 and 50 characters/i)
  })

  test('login, session, dashboard and MITRE APIs work together', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_admin'),
      password,
      role: 'ADMIN',
    })

    try {
      const loginData = await login(user.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }

      const me = await request(app).get('/api/auth/me').set(auth)
      expect(me.status).toBe(200)
      expect(me.body.user.role).toBe('ADMIN')
      expect(me.body.session.status).toBe('ACTIVE')

      const dashboard = await request(app).get('/api/dashboard').set(auth)
      expect(dashboard.status).toBe(200)
      expect(dashboard.body.summary).toEqual(
        expect.objectContaining({
          eventCount: expect.any(Number),
          detectionCount: expect.any(Number),
          openAlertCount: expect.any(Number),
        })
      )

      const mitre = await request(app).get('/api/mitre').set(auth)
      expect(mitre.status).toBe(200)
      expect(mitre.body.mappings).toEqual(expect.any(Array))
      expect(
        mitre.body.mappings.some((item) => item.techniqueId === 'T1078')
      ).toBe(true)

      const csv = await request(app).get('/api/reports/incident.csv').set(auth)
      expect(csv.status).toBe(200)
      expect(csv.headers['content-type']).toMatch(/text\/csv/)
      expect(csv.headers['content-disposition']).toMatch(
        /decoydesk-incident-evidence\.csv/
      )
      expect(csv.text).toMatch(/"record_type","record_id","timestamp"/)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('initial risk is translated into the initial response mode', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_initial_policy'),
      password,
      role: 'USER',
    })

    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const failed = await request(app)
          .post('/api/auth/login')
          .send({ username: user.username, password: 'Wrong_' + attempt + 'X' })
        expect(failed.status).toBe(401)
      }

      const loginData = await login(user.username, password)

      expect(loginData.session).not.toHaveProperty('riskScore')
      expect(loginData.session).not.toHaveProperty('riskLevel')
      expect(loginData.session).not.toHaveProperty('mode')

      const storedSession = db
        .prepare(
          'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(loginData.session.id)

      expect(storedSession.risk_score).toBeGreaterThanOrEqual(35)
      expect(storedSession.risk_level).toBe('MEDIUM')
      expect(storedSession.mode).toBe('MONITORED')
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('USER receives a real synthetic file preview when opening an asset', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_user'),
      password,
      role: 'USER',
    })

    try {
      const loginData = await login(user.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }

      const workspace = await request(app).get('/api/workspace').set(auth)
      expect(workspace.status).toBe(200)
      expect(workspace.body.title).toBe('My Workspace')
      expect(workspace.body.assets.length).toBeGreaterThan(0)
      expect(workspace.body).not.toHaveProperty('workspaceType')
      expect(workspace.body).not.toHaveProperty('safety')

      const firstOpen = await request(app).post('/api/workspace/open').set(auth)
      expect(firstOpen.status).toBe(201)
      expect(firstOpen.body.alreadyOpened).toBe(false)

      const secondOpen = await request(app)
        .post('/api/workspace/open')
        .set(auth)
      expect(secondOpen.status).toBe(200)
      expect(secondOpen.body.alreadyOpened).toBe(true)

      const workspaceOpenCount = db
        .prepare(
          "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'WORKSPACE_OPEN'"
        )
        .get(loginData.session.id).count
      expect(workspaceOpenCount).toBe(1)

      const assetId = workspace.body.assets[0].id
      const opened = await request(app)
        .post('/api/workspace/assets/' + assetId + '/open')
        .set(auth)

      expect(opened.status).toBe(201)
      expect(opened.body.asset.id).toBe(assetId)
      expect(opened.body.asset).not.toHaveProperty('sensitivity')
      expect(opened.body.asset).not.toHaveProperty('workspace_type')
      expect(opened.body.asset).not.toHaveProperty('data_reference')
      expect(opened.body.preview).toEqual(
        expect.objectContaining({
          format: expect.any(String),
        })
      )
      expect(opened.body.preview.banner).toBeUndefined()
      expect(opened.body.event).toBeUndefined()
      expect(opened.body.pipeline).toBeUndefined()
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('USER can download in NORMAL mode but exports are blocked once risk moves the session to MONITORED', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_file_user'),
      password,
      role: 'USER',
    })

    try {
      const loginData = await login(user.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }

      const workspace = await request(app).get('/api/workspace').set(auth)
      const sensitiveAsset = workspace.body.assets.find(
        (item) => item.name === 'Payroll.xlsx'
      )
      const mediumAsset = workspace.body.assets.find(
        (item) => item.name === 'Project_Report.pdf'
      )
      expect(sensitiveAsset).toBeTruthy()
      expect(mediumAsset).toBeTruthy()

      const normalDownload = await request(app)
        .post('/api/workspace/assets/' + mediumAsset.id + '/download')
        .set(auth)

      expect(normalDownload.status).toBe(201)
      expect(normalDownload.body.download.completed).toBe(true)
      expect(normalDownload.body.download.filename).toBe('Project_Report.pdf')
      expect(normalDownload.body.download.contentType).toBe('application/pdf')
      expect(normalDownload.body.download.contentBase64).toBeTruthy()
      expect(normalDownload.body.download.sizeBytes).toBeGreaterThan(500)
      expect(
        Buffer.from(normalDownload.body.download.contentBase64, 'base64')
          .subarray(0, 4)
          .toString('ascii')
      ).toBe('%PDF')
      expect(normalDownload.body.event).toBeUndefined()
      expect(normalDownload.body.pipeline).toBeUndefined()
      expect(normalDownload.body.preview.banner).toBeUndefined()

      const blockedSensitive = await request(app)
        .post('/api/workspace/assets/' + sensitiveAsset.id + '/download')
        .set(auth)

      expect(blockedSensitive.status).toBe(403)
      expect(blockedSensitive.body.code).toBe('MONITORED_DOWNLOAD_BLOCKED')
      expect(blockedSensitive.body.download).toBeUndefined()

      const session = db
        .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
        .get(loginData.session.id)
      expect(session.risk_level).toBe('MEDIUM')
      expect(session.mode).toBe('MONITORED')

      const monitoredMediumDownload = await request(app)
        .post('/api/workspace/assets/' + mediumAsset.id + '/download')
        .set(auth)
      expect(monitoredMediumDownload.status).toBe(201)
      expect(monitoredMediumDownload.body.download.completed).toBe(true)

      const blockAudit = db
        .prepare(
          "SELECT details_json FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_POLICY_BLOCKED' ORDER BY id DESC LIMIT 1"
        )
        .get(loginData.session.id)
      expect(JSON.parse(blockAudit.details_json).reason).toBe(
        'MONITORED_SENSITIVE_DOWNLOAD'
      )

      const searched = await request(app)
        .post('/api/workspace/search')
        .set(auth)
        .send({ query: sensitiveAsset.name.split('.')[0] })

      expect(searched.status).toBe(200)
      expect(searched.body.resultCount).toBeGreaterThan(0)
      expect(
        searched.body.assets.some((item) => item.name === sensitiveAsset.name)
      ).toBe(true)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('USER crossing five sensitive files moves the session into DECEPTION mode', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_user_deception'),
      password,
      role: 'USER',
    })

    try {
      const loginData = await login(user.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }

      const workspace = await request(app).get('/api/workspace').set(auth)
      expect(workspace.status).toBe(200)
      expect(workspace.body.title).toBe('My Workspace')

      const assets = workspace.body.assets.slice(0, 5)
      expect(assets).toHaveLength(5)

      for (const asset of assets) {
        const opened = await request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(auth)

        expect(opened.status).toBe(201)
      }

      const dashboard = await request(app).get('/api/dashboard').set(auth)
      expect(dashboard.status).toBe(403)

      const decoyWorkspace = await request(app).get('/api/workspace').set(auth)

      expect(decoyWorkspace.status).toBe(200)
      expect(decoyWorkspace.body.title).toBe('My Workspace')
      expect(decoyWorkspace.body.assets.length).toBeGreaterThan(0)
      expect(decoyWorkspace.body).not.toHaveProperty('workspaceType')
      expect(decoyWorkspace.body).not.toHaveProperty('banner')

      const portal = await request(app)
        .post('/api/workspace/decoy-portal/interact')
        .set(auth)

      expect(portal.status).toBe(201)
      expect(portal.body.event).toBeUndefined()
      expect(portal.body.pipeline).toBeUndefined()
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('deception portal interaction creates dedicated detection evidence', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const admin = await createUser({
      username: unique('jest_portal_admin'),
      password,
      role: 'ADMIN',
    })
    const user = await createUser({
      username: unique('jest_portal_user'),
      password,
      role: 'USER',
    })

    try {
      const adminLogin = await login(admin.username, password)
      const userLogin = await login(user.username, password)
      const adminAuth = { Authorization: 'Bearer ' + adminLogin.token }
      const userAuth = { Authorization: 'Bearer ' + userLogin.token }

      const workspace = await request(app).get('/api/workspace').set(userAuth)
      expect(workspace.status).toBe(200)

      for (const asset of workspace.body.assets.slice(0, 5)) {
        const opened = await request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(userAuth)
        expect(opened.status).toBe(201)
      }

      const portal = await request(app)
        .post('/api/workspace/decoy-portal/interact')
        .set(userAuth)
      expect(portal.status).toBe(201)

      const investigation = await request(app)
        .get(
          '/api/investigation?sessionId=' +
            encodeURIComponent(userLogin.session.id)
        )
        .set(adminAuth)

      expect(investigation.status).toBe(200)
      expect(
        investigation.body.detections.some(
          (item) => item.rule_name === 'DECOY_PORTAL_INTERACTION'
        )
      ).toBe(true)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(admin.id, user.id)
    }
  })

  test('USER cannot access analyst operations APIs', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_user_denied'),
      password,
      role: 'USER',
    })

    try {
      const loginData = await login(user.username, password)
      const token = 'Bearer ' + loginData.token
      const responses = await Promise.all([
        request(app).get('/api/investigation').set('Authorization', token),
        request(app).get('/api/replay').set('Authorization', token),
        request(app).get('/api/mitre').set('Authorization', token),
        request(app).get('/api/reports/incident').set('Authorization', token),
        request(app)
          .post('/api/simulator/run')
          .set('Authorization', token)
          .send({
            scenario: 'SUSPICIOUS_BURST',
          }),
      ])

      responses.forEach((response) => {
        expect(response.status).toBe(403)
      })
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('role dashboards return role-scoped data', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const analyst = await createUser({
      username: unique('jest_role_analyst'),
      password,
      role: 'ADMIN',
    })
    const admin = await createUser({
      username: unique('jest_role_admin'),
      password,
      role: 'ADMIN',
    })

    try {
      const analystLogin = await login(analyst.username, password)
      const analystDashboard = await request(app)
        .get('/api/dashboard')
        .set('Authorization', 'Bearer ' + analystLogin.token)

      expect(analystDashboard.status).toBe(200)
      expect(analystDashboard.body.role).toBe('ADMIN')
      expect(analystDashboard.body.scope).toBe('SECURITY_OPERATIONS')
      expect(analystDashboard.body.global.activeSessions).toEqual(
        expect.any(Number)
      )
      expect(analystDashboard.body.admin).toEqual(
        expect.objectContaining({
          totalUsers: expect.any(Number),
          activeUsers: expect.any(Number),
          enabledRules: expect.any(Number),
        })
      )

      const adminLogin = await login(admin.username, password)
      const adminDashboard = await request(app)
        .get('/api/dashboard')
        .set('Authorization', 'Bearer ' + adminLogin.token)

      expect(adminDashboard.status).toBe(200)
      expect(adminDashboard.body.role).toBe('ADMIN')
      expect(adminDashboard.body.admin.totalUsers).toEqual(expect.any(Number))
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(analyst.id)
      db.prepare('DELETE FROM users WHERE id = ?').run(admin.id)
    }
  })

  test('ADMIN can inspect another session without gaining admin access', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const analyst = await createUser({
      username: unique('jest_scope_analyst'),
      password,
      role: 'ADMIN',
    })
    const victim = await createUser({
      username: unique('jest_scope_user'),
      password,
      role: 'USER',
    })

    try {
      const victimLogin = await login(victim.username, password)
      const analystLogin = await login(analyst.username, password)
      const analystAuth = { Authorization: 'Bearer ' + analystLogin.token }

      const sessions = await request(app)
        .get('/api/analyst/sessions')
        .set(analystAuth)

      expect(sessions.status).toBe(200)
      expect(
        sessions.body.sessions.some(
          (item) => item.id === victimLogin.session.id
        )
      ).toBe(true)
      expect(
        sessions.body.sessions.some((item) => item.username === victim.username)
      ).toBe(true)

      const replay = await request(app)
        .get(
          '/api/replay?sessionId=' + encodeURIComponent(victimLogin.session.id)
        )
        .set(analystAuth)

      expect(replay.status).toBe(200)
      expect(replay.body.sessionId).toBe(victimLogin.session.id)

      const mitre = await request(app)
        .get(
          '/api/mitre?sessionId=' + encodeURIComponent(victimLogin.session.id)
        )
        .set(analystAuth)

      expect(mitre.status).toBe(200)
      expect(mitre.body.sessionId).toBe(victimLogin.session.id)

      const report = await request(app)
        .get(
          '/api/reports/incident?sessionId=' +
            encodeURIComponent(victimLogin.session.id)
        )
        .set(analystAuth)

      expect(report.status).toBe(200)
      expect(report.body.session.id).toBe(victimLogin.session.id)

      const csv = await request(app)
        .get(
          '/api/reports/incident.csv?sessionId=' +
            encodeURIComponent(victimLogin.session.id)
        )
        .set(analystAuth)

      expect(csv.status).toBe(200)
      expect(csv.headers['content-type']).toMatch(/text\/csv/)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(analyst.id)
      db.prepare('DELETE FROM users WHERE id = ?').run(victim.id)
    }
  })

  test('ADMIN can change a user role and deactivate the account', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const admin = await createUser({
      username: unique('jest_role_admin'),
      password,
      role: 'ADMIN',
    })
    const user = await createUser({
      username: unique('jest_role_user'),
      password,
      role: 'USER',
    })

    try {
      const adminLogin = await login(admin.username, password)
      const userLogin = await login(user.username, password)
      const adminAuth = { Authorization: 'Bearer ' + adminLogin.token }

      const roleChange = await request(app)
        .patch('/api/admin/users/' + user.id + '/role')
        .set(adminAuth)
        .send({ role: 'ADMIN' })

      expect(roleChange.status).toBe(200)
      expect(roleChange.body.user.role).toBe('ADMIN')

      const meAfterRoleChange = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer ' + userLogin.token)

      expect(meAfterRoleChange.status).toBe(200)
      expect(meAfterRoleChange.body.user.role).toBe('ADMIN')

      const disabled = await request(app)
        .patch('/api/admin/users/' + user.id + '/status')
        .set(adminAuth)
        .send({ isActive: false })

      expect(disabled.status).toBe(200)

      const rejected = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer ' + userLogin.token)

      expect(rejected.status).toBe(401)
      expect(rejected.body.message).toMatch(/inactive/i)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(admin.id)
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('RBAC denies USER access to admin endpoint', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_user_denied_admin'),
      password,
      role: 'USER',
    })

    try {
      const loginData = await login(user.username, password)
      const response = await request(app)
        .get('/api/admin/users')
        .set('Authorization', 'Bearer ' + loginData.token)

      expect(response.status).toBe(403)
      expect(response.body.message).toMatch(/not authorized/i)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('suspicious burst changes only the isolated simulation session', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const admin = await createUser({
      username: unique('jest_sim_admin'),
      password,
      role: 'ADMIN',
    })

    try {
      const loginData = await login(admin.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }
      const adminStateBefore = db
        .prepare(
          'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(loginData.session.id)
      const dashboardBefore = await request(app).get('/api/dashboard').set(auth)

      const started = await request(app)
        .post('/api/simulator/session')
        .set(auth)
      expect(started.status).toBe(201)
      expect(started.body.session.is_simulation).toBe(1)
      const simulationSessionId = started.body.session.id

      const simulation = await request(app)
        .post('/api/simulator/run')
        .set(auth)
        .send({
          scenario: 'SUSPICIOUS_BURST',
          sessionId: simulationSessionId,
        })

      expect(simulation.status).toBe(201)
      expect(simulation.body.steps).toHaveLength(5)
      const triggeredStep = simulation.body.steps.find(
        (step) => step.detections && step.detections.length > 0
      )
      expect(triggeredStep).toBeTruthy()
      expect(triggeredStep.riskUpdates[0].level).toBe('HIGH')
      expect(triggeredStep.policyChanges[0].decision.targetMode).toBe(
        'DECEPTION'
      )

      const adminStateAfter = db
        .prepare(
          'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(loginData.session.id)
      expect(adminStateAfter).toEqual(adminStateBefore)

      const dashboardAfter = await request(app).get('/api/dashboard').set(auth)
      expect(dashboardAfter.body.session).toEqual(
        expect.objectContaining(adminStateBefore)
      )
      expect(dashboardAfter.body.global.activeSessions).toBe(
        dashboardBefore.body.global.activeSessions
      )

      const replay = await request(app)
        .get('/api/replay?sessionId=' + encodeURIComponent(simulationSessionId))
        .set(auth)
      expect(replay.status).toBe(200)
      expect(replay.body.timeline.length).toBeGreaterThan(0)

      const investigation = await request(app)
        .get(
          '/api/investigation?sessionId=' +
            encodeURIComponent(simulationSessionId)
        )
        .set(auth)
      expect(investigation.status).toBe(200)
      expect(investigation.body.session.is_simulation).toBe(1)
    } finally {
      db.prepare('DELETE FROM users WHERE username = ?').run(
        'decoydesk-simulation-' + admin.id
      )
      db.prepare('DELETE FROM users WHERE id = ?').run(admin.id)
    }
  })
})

afterAll(() => {
  db.close()
})
