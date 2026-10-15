const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function makeAccount(role) {
  const password = 'RoleTest_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: unique(role.toLowerCase()),
    password,
    role,
  })

  const response = await request(app).post('/api/auth/login').send({
    username: user.username,
    password,
  })

  expect(response.status).toBe(200)

  return {
    user,
    token: response.body.token,
    session: response.body.session,
    auth: { Authorization: 'Bearer ' + response.body.token },
  }
}

describe('Role and workflow integration', () => {
  test('USER receives only a workspace and can open and download files without telemetry disclosure', async () => {
    const account = await makeAccount('USER')

    try {
      const dashboard = await request(app)
        .get('/api/dashboard')
        .set(account.auth)

      expect(dashboard.status).toBe(403)

      const workspace = await request(app)
        .get('/api/workspace')
        .set(account.auth)

      expect(workspace.status).toBe(200)
      expect(workspace.body.title).toBe('My Workspace')
      expect(workspace.body.assets.length).toBeGreaterThanOrEqual(6)
      expect(workspace.body.assets[0].folder).toBeTruthy()
      expect(workspace.body).not.toHaveProperty('workspaceType')
      expect(workspace.body).not.toHaveProperty('safety')
      expect(workspace.body.assets[0]).not.toHaveProperty('sensitivity')
      expect(workspace.body.assets[0]).not.toHaveProperty('workspace_type')
      expect(workspace.body.assets[0]).not.toHaveProperty('data_reference')

      const asset = workspace.body.assets[0]

      const open = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/open')
        .set(account.auth)

      expect(open.status).toBe(201)
      expect(open.body.preview).toBeTruthy()
      expect(open.body).not.toHaveProperty('event')
      expect(open.body).not.toHaveProperty('pipeline')

      const download = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(account.auth)

      expect(download.status).toBe(201)
      expect(download.body.download.completed).toBe(true)
      expect(download.body).not.toHaveProperty('event')
      expect(download.body).not.toHaveProperty('pipeline')
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
    }
  })

  test('ADMIN receives SOC data and can investigate another session', async () => {
    const analyst = await makeAccount('ADMIN')
    const user = await makeAccount('USER')

    try {
      const dashboard = await request(app)
        .get('/api/dashboard')
        .set(analyst.auth)

      expect(dashboard.status).toBe(200)
      expect(dashboard.body.scope).toBe('SECURITY_OPERATIONS')
      expect(dashboard.body.global).toEqual(
        expect.objectContaining({
          activeSessions: expect.any(Number),
          riskDistribution: expect.any(Array),
          detectionFrequency: expect.any(Array),
          deceptionSessions: expect.any(Number),
          decoyInteractions24h: expect.any(Number),
        })
      )

      const sessions = await request(app)
        .get('/api/analyst/sessions')
        .set(analyst.auth)

      expect(sessions.status).toBe(200)
      const target = sessions.body.sessions.find(
        (session) => session.id === user.session.id
      )
      expect(target).toBeTruthy()
      expect(target.username).toBe(user.user.username)

      const investigation = await request(app)
        .get(
          '/api/investigation?sessionId=' + encodeURIComponent(user.session.id)
        )
        .set(analyst.auth)

      expect(investigation.status).toBe(200)
      expect(investigation.body.session.id).toBe(user.session.id)

      const replay = await request(app)
        .get('/api/replay?sessionId=' + encodeURIComponent(user.session.id))
        .set(analyst.auth)

      expect(replay.status).toBe(200)
      expect(replay.body.sessionId).toBe(user.session.id)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        analyst.user.id,
        user.user.id
      )
    }
  })

  test('ADMIN receives governance data and policy controls', async () => {
    const admin = await makeAccount('ADMIN')

    try {
      const dashboard = await request(app).get('/api/dashboard').set(admin.auth)

      expect(dashboard.status).toBe(200)
      expect(dashboard.body.admin).toEqual(
        expect.objectContaining({
          totalUsers: expect.any(Number),
          activeUsers: expect.any(Number),
          enabledRules: expect.any(Number),
          deniedAccess24h: expect.any(Number),
        })
      )

      const policies = await request(app)
        .get('/api/admin/policies')
        .set(admin.auth)

      expect(policies.status).toBe(200)
      expect(policies.body.policies.length).toBeGreaterThanOrEqual(4)

      const assets = await request(app).get('/api/admin/assets').set(admin.auth)

      expect(assets.status).toBe(200)
      expect(assets.body.assets.length).toBeGreaterThanOrEqual(12)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(admin.user.id)
    }
  })

  test('admin role changes are reflected on active sessions', async () => {
    const admin = await makeAccount('ADMIN')
    const user = await makeAccount('USER')

    try {
      const change = await request(app)
        .patch('/api/admin/users/' + user.user.id + '/role')
        .set(admin.auth)
        .send({ role: 'ADMIN' })

      expect(change.status).toBe(200)
      expect(change.body.user.role).toBe('ADMIN')

      const me = await request(app).get('/api/auth/me').set(user.auth)

      expect(me.status).toBe(200)
      expect(me.body.user.role).toBe('ADMIN')
      expect(me.body.session).toBeTruthy()
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        user.user.id
      )
    }
  })
})

afterAll(() => {
  db.close()
})
