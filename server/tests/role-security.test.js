const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function createAndLogin(role, userAgent = 'DecoyDesk-Test/1.0') {
  const password = 'Test_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: unique(role.toLowerCase()),
    password,
    role,
  })

  const login = await request(app)
    .post('/api/auth/login')
    .set('User-Agent', userAgent)
    .send({
      username: user.username,
      password,
    })

  expect(login.status).toBe(200)
  return {
    user,
    token: login.body.token,
    session: login.body.session,
  }
}

function auth(token) {
  return { Authorization: 'Bearer ' + token }
}

describe('Role security boundaries', () => {
  test('ADMIN role alone does not increase initial risk', async () => {
    const admin = await createAndLogin('ADMIN', 'Same-Context/1.0')
    const user = await createAndLogin('USER', 'Same-Context/1.0')

    try {
      const adminSession = db
        .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
        .get(admin.session.id)
      const userSession = db
        .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
        .get(user.session.id)

      expect(adminSession.risk_score).toBe(5)
      expect(userSession.risk_score).toBe(5)
      expect(adminSession.risk_level).toBe('LOW')
      expect(adminSession.mode).toBe('NORMAL')
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(admin.user.id, user.user.id)
    }
  })

  test('USER receives only a workspace-safe representation', async () => {
    const { user, token } = await createAndLogin('USER')

    try {
      const workspace = await request(app)
        .get('/api/workspace')
        .set(auth(token))

      expect(workspace.status).toBe(200)
      expect(workspace.body.title).toBe('My Workspace')
      expect(workspace.body.assets.length).toBeGreaterThan(0)
      expect(workspace.body).not.toHaveProperty('workspaceType')
      expect(workspace.body).not.toHaveProperty('safety')

      const asset = workspace.body.assets[0]
      expect(asset).not.toHaveProperty('sensitivity')
      expect(asset).not.toHaveProperty('workspace_type')
      expect(asset).not.toHaveProperty('data_reference')

      const me = await request(app)
        .get('/api/auth/me')
        .set(auth(token))

      expect(me.status).toBe(200)
      expect(me.body.session).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          status: 'ACTIVE',
        })
      )
      expect(me.body.session).not.toHaveProperty('riskScore')
      expect(me.body.session).not.toHaveProperty('riskLevel')
      expect(me.body.session).not.toHaveProperty('mode')

      const heartbeat = await request(app)
        .post('/api/auth/heartbeat')
        .set(auth(token))

      expect(heartbeat.status).toBe(200)
      expect(heartbeat.body.session).not.toHaveProperty('risk_score')
      expect(heartbeat.body.session).not.toHaveProperty('risk_level')
      expect(heartbeat.body.session).not.toHaveProperty('mode')

      const sessions = await request(app)
        .get('/api/auth/sessions')
        .set(auth(token))

      expect(sessions.status).toBe(403)

      const opened = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/open')
        .set(auth(token))

      expect(opened.status).toBe(201)
      expect(opened.body.preview).toBeTruthy()
      expect(opened.body).not.toHaveProperty('pipeline')
      expect(opened.body).not.toHaveProperty('event')
      expect(opened.body.asset).not.toHaveProperty('workspace_type')
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('USER cannot access SOC telemetry APIs', async () => {
    const { user, token } = await createAndLogin('USER')

    try {
      for (const url of [
        '/api/dashboard',
        '/api/risk',
        '/api/policy',
        '/api/detections',
        '/api/alerts',
        '/api/events',
      ]) {
        const response = await request(app)
          .get(url)
          .set(auth(token))

        expect(response.status).toBe(403)
      }
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('analyst can inspect another session but USER cannot', async () => {
    const target = await createAndLogin('USER', 'Chrome/Target')
    const analyst = await createAndLogin('ADMIN')

    try {
      const sessionId = target.session.id

      const denied = await request(app)
        .get('/api/investigation?sessionId=' + encodeURIComponent(sessionId))
        .set(auth(target.token))
      expect(denied.status).toBe(403)

      const allowed = await request(app)
        .get('/api/investigation?sessionId=' + encodeURIComponent(sessionId))
        .set(auth(analyst.token))
      expect(allowed.status).toBe(200)
      expect(allowed.body.session.id).toBe(sessionId)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        target.user.id,
        analyst.user.id
      )
    }
  })

  test('five failed logins force a successful login into deception', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const username = unique('failed_burst')
    const user = await createUser({
      username,
      password,
      role: 'USER',
    })

    try {
      for (let index = 0; index < 5; index += 1) {
        const failed = await request(app)
          .post('/api/auth/login')
          .set('User-Agent', 'Known-Device/1.0')
          .send({
            username,
            password: 'WrongPassword_' + index,
          })

        expect(failed.status).toBe(401)
      }

      const login = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Known-Device/1.0')
        .send({ username, password })

      expect(login.status).toBe(200)
      expect(login.body.user.role).toBe('USER')
      expect(login.body.session).not.toHaveProperty('riskLevel')
      expect(login.body.session).not.toHaveProperty('mode')

      const storedSession = db
        .prepare(
          'SELECT risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(login.body.session.id)

      expect(storedSession.risk_level).toBe('HIGH')
      expect(storedSession.mode).toBe('DECEPTION')
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('high-risk administrator loses administrative controls but keeps role', async () => {
    const admin = await createAndLogin('ADMIN')
    const user = await createAndLogin('USER')

    try {
      const normalAssetIds = db
        .prepare(
          "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY id LIMIT 5"
        )
        .all()

      expect(normalAssetIds.length).toBe(5)

      for (const asset of normalAssetIds) {
        const response = await request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(auth(admin.token))
        expect(response.status).toBe(201)
      }

      const me = await request(app)
        .get('/api/auth/me')
        .set(auth(admin.token))

      expect(me.status).toBe(200)
      expect(me.body.user.role).toBe('ADMIN')
      expect(me.body.session.riskLevel).toBe('HIGH')
      expect(me.body.session.mode).toBe('DECEPTION')

      const adminUsers = await request(app)
        .get('/api/admin/users')
        .set(auth(admin.token))

      expect(adminUsers.status).toBe(200)

      const blockedMutation = await request(app)
        .patch('/api/admin/users/' + user.user.id + '/status')
        .set(auth(admin.token))
        .send({ isActive: false })
      expect(blockedMutation.status).toBe(403)
      expect(blockedMutation.body.message).toMatch(/high-impact administrator changes require/i)

      const analystView = await request(app)
        .get('/api/analyst/sessions')
        .set(auth(admin.token))

      expect(analystView.status).toBe(200)

      const newAdmin = await createAndLogin('ADMIN')
      try {
        const adminUsersFromTrustedSession = await request(app)
          .get('/api/admin/users')
          .set(auth(newAdmin.token))

        expect(adminUsersFromTrustedSession.status).toBe(200)
      } finally {
        db.prepare('DELETE FROM users WHERE id = ?').run(newAdmin.user.id)
      }
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(admin.user.id)
      db.prepare('DELETE FROM users WHERE id = ?').run(user.user.id)
    }
  })

  test('a single browser context change is not enough to raise session risk', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const username = unique('context')
    const user = await createUser({
      username,
      password,
      role: 'USER',
    })

    try {
      const first = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Known-Device/1.0')
        .send({ username, password })

      expect(first.status).toBe(200)
      expect(first.body.session).not.toHaveProperty('riskLevel')
      expect(first.body.session).not.toHaveProperty('mode')

      const firstStoredSession = db
        .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
        .get(first.body.session.id)

      expect(firstStoredSession.risk_level).toBe('LOW')
      expect(firstStoredSession.mode).toBe('NORMAL')

      const second = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Unknown-Device/9.9')
        .send({ username, password })

      expect(second.status).toBe(200)
      expect(second.body.user.role).toBe('USER')
      expect(second.body.session).not.toHaveProperty('riskLevel')
      expect(second.body.session).not.toHaveProperty('mode')

      const secondStoredSession = db
        .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
        .get(second.body.session.id)

      expect(secondStoredSession.risk_level).toBe('LOW')
      expect(secondStoredSession.mode).toBe('NORMAL')
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('medium-risk administrator cannot use governance controls', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('medium_admin'),
      password,
      role: 'ADMIN',
    })

    try {
      const known = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Known-Admin-Device/1.0')
        .send({ username: user.username, password })

      expect(known.status).toBe(200)

      // Failed password attempts after a successful login are stronger evidence
      // than a simple browser change, so they should be the risk trigger here.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const failed = await request(app)
          .post('/api/auth/login')
          .set('User-Agent', 'Known-Admin-Device/1.0')
          .send({ username: user.username, password: 'Wrong_Admin_' + attempt })
        expect(failed.status).toBe(401)
      }

      const unknown = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Unknown-Admin-Device/9.9')
        .send({ username: user.username, password })

      expect(unknown.status).toBe(200)

      const stored = db
        .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
        .get(unknown.body.session.id)

      expect(stored.risk_level).toBe('MEDIUM')
      expect(stored.mode).toBe('MONITORED')

      const dashboard = await request(app)
        .get('/api/dashboard')
        .set(auth(unknown.body.token))
      expect(dashboard.status).toBe(200)

      const adminUsersRead = await request(app)
        .get('/api/admin/users')
        .set(auth(unknown.body.token))
      expect(adminUsersRead.status).toBe(200)

      const blockedChange = await request(app)
        .patch('/api/admin/users/' + user.id + '/status')
        .set(auth(unknown.body.token))
        .send({ isActive: false })
      expect(blockedChange.status).toBe(403)
      expect(blockedChange.body.message).toMatch(/high-impact administrator changes require/i)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('admin cannot self-deactivate and role changes are audited', async () => {
    const admin = await createAndLogin('ADMIN')
    const target = await createAndLogin('USER')

    try {
      const selfDeactivate = await request(app)
        .patch('/api/admin/users/' + admin.user.id + '/status')
        .set(auth(admin.token))
        .send({ isActive: false })

      expect(selfDeactivate.status).toBe(400)

      const roleChange = await request(app)
        .patch('/api/admin/users/' + target.user.id + '/role')
        .set(auth(admin.token))
        .send({ role: 'ADMIN' })

      expect(roleChange.status).toBe(200)
      expect(roleChange.body.user.role).toBe('ADMIN')

      const audit = await request(app)
        .get('/api/admin/audit-logs?limit=20')
        .set(auth(admin.token))

      expect(audit.status).toBe(200)
      expect(
        audit.body.logs.some((item) => item.action === 'USER_ROLE_CHANGED')
      ).toBe(true)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        target.user.id
      )
    }
  })
})

afterAll(() => {
  db.close()
})
