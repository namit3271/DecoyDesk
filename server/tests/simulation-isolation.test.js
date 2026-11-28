const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function createAccount(role) {
  const password = 'SimulationTest_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: unique(role.toLowerCase()),
    password,
    role,
  })
  const login = await request(app)
    .post('/api/auth/login')
    .set('user-agent', 'SimulationIsolationTest/1.0')
    .send({ username: user.username, password })

  expect(login.status).toBe(200)

  return {
    user,
    session: login.body.session,
    auth: { Authorization: 'Bearer ' + login.body.token },
  }
}

describe('isolated controlled simulations', () => {
  test('ADMIN runs scenarios in a dedicated USER session without changing the ADMIN session', async () => {
    const admin = await createAccount('ADMIN')
    const secondAdmin = await createAccount('ADMIN')
    const before = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(admin.session.id)
    const dashboardBefore = await request(app)
      .get('/api/dashboard')
      .set(admin.auth)

    let simulationUserId

    try {
      const started = await request(app)
        .post('/api/simulator/session')
        .set(admin.auth)

      expect(started.status).toBe(201)
      expect(started.body.session).toEqual(
        expect.objectContaining({
          role: 'USER',
          is_simulation: 1,
          status: 'ACTIVE',
        })
      )

      const simulationSessionId = started.body.session.id
      const run = await request(app)
        .post('/api/simulator/run')
        .set(admin.auth)
        .send({
          scenario: 'SUSPICIOUS_BURST',
          sessionId: simulationSessionId,
        })

      expect(run.status).toBe(201)
      expect(run.body.steps).toHaveLength(5)
      expect(run.body.scorecard).toEqual(
        expect.objectContaining({
          scenario: 'SUSPICIOUS_BURST',
          score: 100,
          maxScore: 100,
          result: 'PASS',
        })
      )
      expect(run.body.scorecard.metrics).toEqual(
        expect.objectContaining({
          detection: expect.objectContaining({ passed: true, points: 30 }),
          risk: expect.objectContaining({ passed: true, points: 20 }),
          policy: expect.objectContaining({ passed: true, points: 25 }),
          alert: expect.objectContaining({ passed: true, points: 15 }),
          evidence: expect.objectContaining({ passed: true, points: 10 }),
        })
      )

      const savedScorecards = await request(app)
        .get(
          '/api/simulator/scorecards/' + encodeURIComponent(simulationSessionId)
        )
        .set(admin.auth)
      expect(savedScorecards.status).toBe(200)
      expect(savedScorecards.body.scorecards).toHaveLength(1)
      expect(savedScorecards.body.scorecards[0].score).toBe(100)

      const adminAfter = db
        .prepare(
          'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(admin.session.id)
      expect(adminAfter).toEqual(before)

      const simulationEvents = db
        .prepare('SELECT details_json FROM events WHERE session_id = ?')
        .all(simulationSessionId)
      expect(simulationEvents.length).toBe(5)
      expect(
        simulationEvents.every((event) => {
          const details = JSON.parse(event.details_json || '{}')
          return details.simulated === true && details.safeSimulation === true
        })
      ).toBe(true)

      const dashboardAfter = await request(app)
        .get('/api/dashboard')
        .set(admin.auth)
      expect(dashboardAfter.status).toBe(200)
      for (const metric of [
        'activeSessions',
        'highRiskSessions',
        'openAlerts',
        'detections24h',
        'events24h',
        'deceptionSessions',
      ]) {
        expect(dashboardAfter.body.global[metric]).toBe(
          dashboardBefore.body.global[metric]
        )
      }
      expect(dashboardAfter.body.admin.totalUsers).toBe(
        dashboardBefore.body.admin.totalUsers
      )

      const userDirectory = await request(app)
        .get('/api/admin/users')
        .set(admin.auth)
      expect(userDirectory.status).toBe(200)
      expect(
        userDirectory.body.users.some((entry) =>
          entry.username.startsWith('decoydesk-simulation-')
        )
      ).toBe(false)

      const investigation = await request(app)
        .get(
          '/api/investigation?sessionId=' +
            encodeURIComponent(simulationSessionId)
        )
        .set(admin.auth)
      expect(investigation.status).toBe(200)
      expect(investigation.body.session.is_simulation).toBe(1)

      const burstDetection = investigation.body.detections.find(
        (detection) => detection.rule_name === 'SENSITIVE_ASSET_BURST'
      )
      expect(burstDetection).toBeTruthy()

      const riskAssessment = investigation.body.riskTimeline.find((item) =>
        JSON.parse(item.reasons_json || '[]').some(
          (reason) => reason.detectionId === burstDetection.id
        )
      )
      expect(riskAssessment).toEqual(
        expect.objectContaining({
          risk_level: 'HIGH',
          risk_score: expect.any(Number),
        })
      )

      const linkedAlert = investigation.body.alerts.find(
        (alert) => alert.detection_id === burstDetection.id
      )
      expect(linkedAlert).toEqual(
        expect.objectContaining({
          severity: 'HIGH',
          status: 'OPEN',
        })
      )

      const policyChange = investigation.body.auditLogs.find(
        (entry) => entry.action === 'POLICY_MODE_CHANGE'
      )
      expect(policyChange).toBeTruthy()
      expect(JSON.parse(policyChange.details_json)).toEqual(
        expect.objectContaining({
          previousMode: 'NORMAL',
          newMode: 'DECEPTION',
        })
      )

      const adminTarget = await request(app)
        .post('/api/simulator/run')
        .set(admin.auth)
        .send({
          scenario: 'NORMAL_ACTIVITY',
          sessionId: admin.session.id,
        })
      expect(adminTarget.status).toBe(404)

      const crossAdminTarget = await request(app)
        .post('/api/simulator/run')
        .set(secondAdmin.auth)
        .send({
          scenario: 'NORMAL_ACTIVITY',
          sessionId: simulationSessionId,
        })
      expect(crossAdminTarget.status).toBe(404)

      const crossAdminScorecards = await request(app)
        .get(
          '/api/simulator/scorecards/' + encodeURIComponent(simulationSessionId)
        )
        .set(secondAdmin.auth)
      expect(crossAdminScorecards.status).toBe(404)

      simulationUserId = db
        .prepare('SELECT user_id FROM sessions WHERE id = ?')
        .get(simulationSessionId).user_id
    } finally {
      if (simulationUserId) {
        db.prepare('DELETE FROM users WHERE id = ?').run(simulationUserId)
      }
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        secondAdmin.user.id
      )
    }
  })

  test('USER cannot create or run controlled simulations', async () => {
    const user = await createAccount('USER')

    try {
      const start = await request(app)
        .post('/api/simulator/session')
        .set(user.auth)
      expect(start.status).toBe(403)

      const run = await request(app)
        .post('/api/simulator/run')
        .set(user.auth)
        .send({ scenario: 'NORMAL_ACTIVITY', sessionId: user.session.id })
      expect(run.status).toBe(403)
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.user.id)
    }
  })
})

afterAll(() => {
  db.close()
})
