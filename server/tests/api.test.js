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
      expect(mitre.body.mappings.some((item) => item.techniqueId === 'T1078')).toBe(true)

      const csv = await request(app).get('/api/reports/incident.csv').set(auth)
      expect(csv.status).toBe(200)
      expect(csv.headers['content-type']).toMatch(/text\/csv/)
      expect(csv.headers['content-disposition']).toMatch(/decoydesk-incident-evidence\.csv/)
      expect(csv.text).toMatch(/"record_type","record_id","timestamp"/)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  test('RBAC denies analyst access to admin endpoint', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const analyst = await createUser({
      username: unique('jest_analyst'),
      password,
      role: 'ANALYST',
    })

    try {
      const loginData = await login(analyst.username, password)
      const response = await request(app)
        .get('/api/admin/users')
        .set('Authorization', 'Bearer ' + loginData.token)

      expect(response.status).toBe(403)
      expect(response.body.message).toMatch(/not authorized/i)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(analyst.id)
    }
  })

  test('suspicious burst drives risk and deception policy', async () => {
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    const user = await createUser({
      username: unique('jest_sim'),
      password,
      role: 'ADMIN',
    })

    try {
      const loginData = await login(user.username, password)
      const auth = { Authorization: 'Bearer ' + loginData.token }

      const simulation = await request(app)
        .post('/api/simulator/run')
        .set(auth)
        .send({ scenario: 'SUSPICIOUS_BURST' })

      expect(simulation.status).toBe(201)
      expect(simulation.body.steps).toHaveLength(5)
      const triggeredStep = simulation.body.steps.find(
        (step) => step.detections && step.detections.length > 0
      )
      expect(triggeredStep).toBeTruthy()
      expect(triggeredStep.riskUpdates[0].level).toBe('HIGH')
      expect(triggeredStep.policyChanges[0].decision.targetMode).toBe('DECEPTION')

      const dashboard = await request(app).get('/api/dashboard').set(auth)
      expect(dashboard.body.session.risk_level).toBe('HIGH')
      expect(dashboard.body.session.mode).toBe('DECEPTION')

      const replay = await request(app)
        .get('/api/replay')
        .set(auth)
      expect(replay.status).toBe(200)
      expect(replay.body.timeline.length).toBeGreaterThan(0)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })
})


afterAll(() => {
  db.close()
})
