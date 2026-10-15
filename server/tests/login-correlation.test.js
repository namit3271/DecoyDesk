const crypto = require('crypto')
const request = require('supertest')
const originalCorrelationTestFlag =
  process.env.ENABLE_LOGIN_CORRELATION_IN_TESTS
process.env.ENABLE_LOGIN_CORRELATION_IN_TESTS = '1'
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

function loginAs(username, password, sourceIp) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', sourceIp)
    .set('user-agent', 'DecoyDesk-LoginCorrelationTest/1.0')
    .send({ username, password })
}

function cleanup({ users, usernames, sourceIps, sessionIds }) {
  const transaction = db.transaction(() => {
    for (const sessionId of sessionIds.filter(Boolean)) {
      db.prepare(
        'DELETE FROM audit_logs WHERE session_id = ? OR target_id = ?'
      ).run(sessionId, sessionId)
    }

    for (const user of users.filter(Boolean)) {
      db.prepare('DELETE FROM audit_logs WHERE user_id = ?').run(user.id)
    }

    for (const sourceIp of sourceIps) {
      db.prepare(
        "DELETE FROM audit_logs WHERE (action = 'LOGIN_FAILED' AND target_type = 'IP' AND target_id = ?) OR (action = 'LOGIN_CORRELATED_IP_SPRAY' AND target_id = ?)"
      ).run(sourceIp, sourceIp)
    }

    for (const username of usernames) {
      db.prepare(
        "DELETE FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_id = ?"
      ).run(username)
    }

    for (const user of users.filter(Boolean)) {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })

  transaction()
}

describe('Successful-login password-spray correlation', () => {
  test('a successful login after same-IP failures creates high-risk evidence and a visible admin alert', async () => {
    const originalTrustProxy = app.get('trust proxy')
    const sourceIp = '203.0.113.' + (1 + crypto.randomInt(0, 200))
    const adminIp = '198.51.100.' + (1 + crypto.randomInt(0, 200))
    const targetUsername = unique('correlation_target')
    const adminUsername = unique('correlation_admin')
    const targetPassword = 'Strong_' + crypto.randomBytes(10).toString('hex')
    const adminPassword = 'Strong_' + crypto.randomBytes(10).toString('hex')
    const unknownUsernames = [
      unique('spray_a'),
      unique('spray_b'),
      unique('spray_c'),
    ]
    const attemptedUsernames = [
      targetUsername,
      unknownUsernames[0],
      unknownUsernames[1],
      targetUsername,
      unknownUsernames[2],
    ]
    const state = {
      users: [],
      usernames: [...attemptedUsernames, adminUsername],
      sourceIps: [sourceIp, adminIp],
      sessionIds: [],
    }

    app.set('trust proxy', 'loopback')

    try {
      const target = await createUser({
        username: targetUsername,
        password: targetPassword,
        role: 'USER',
      })
      state.users.push(target)
      const admin = await createUser({
        username: adminUsername,
        password: adminPassword,
        role: 'ADMIN',
      })
      state.users.push(admin)

      for (const username of attemptedUsernames) {
        const failed = await loginAs(
          username,
          'Wrong_' + crypto.randomBytes(8).toString('hex'),
          sourceIp
        )
        expect(failed.status).toBe(401)
      }

      const failedIpRows = db
        .prepare(
          "SELECT details_json FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_type = 'IP' AND target_id = ?"
        )
        .all(sourceIp)
      expect(failedIpRows).toHaveLength(5)

      const successful = await loginAs(targetUsername, targetPassword, sourceIp)
      expect(successful.status).toBe(200)
      const targetSessionId = successful.body.session.id
      state.sessionIds.push(targetSessionId)

      const detection = db
        .prepare(
          "SELECT id, rule_name, evidence_json, risk_impact FROM detections WHERE session_id = ? AND rule_name = 'SUCCESSFUL_LOGIN_AFTER_IP_SPRAY' ORDER BY id DESC LIMIT 1"
        )
        .get(targetSessionId)
      expect(detection).toBeTruthy()
      expect(detection.risk_impact).toBeGreaterThanOrEqual(50)

      const evidence = JSON.parse(detection.evidence_json)
      expect(evidence.sourceIp).toBe(sourceIp)
      expect(evidence.successfulUsername).toBe(targetUsername)
      expect(evidence.failedAttempts).toBe(5)
      expect(evidence.distinctUsernames).toBe(4)
      expect(evidence.failedUsernames).toContain(targetUsername)

      const alert = db
        .prepare(
          'SELECT id, severity, title, message, status FROM alerts WHERE detection_id = ?'
        )
        .get(detection.id)
      expect(alert).toBeTruthy()
      expect(alert.title).toBe('Successful login after suspicious IP activity')
      expect(['HIGH', 'CRITICAL']).toContain(alert.severity)
      expect(alert.message).toContain(sourceIp)
      expect(alert.message).toContain(targetUsername)

      const protectedSession = db
        .prepare(
          'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
        )
        .get(targetSessionId)
      expect(protectedSession.risk_score).toBeGreaterThanOrEqual(60)
      expect(['HIGH', 'CRITICAL']).toContain(protectedSession.risk_level)
      expect(protectedSession.mode).toBe('DECEPTION')

      const adminLogin = await loginAs(adminUsername, adminPassword, adminIp)
      expect(adminLogin.status).toBe(200)
      state.sessionIds.push(adminLogin.body.session.id)
      const investigation = await request(app)
        .get('/api/admin/security-investigation?limit=500')
        .set('Authorization', 'Bearer ' + adminLogin.body.token)

      expect(investigation.status).toBe(200)
      const correlationActivity = investigation.body.activity.find(
        (item) =>
          item.action === 'LOGIN_CORRELATED_IP_SPRAY' &&
          item.username === targetUsername &&
          item.sourceIp === sourceIp
      )
      expect(correlationActivity).toBeTruthy()
      expect(correlationActivity.details.detectionId).toBe(detection.id)

      const visibleAlert = investigation.body.alerts.find(
        (item) =>
          item.title === 'Successful login after suspicious IP activity' &&
          item.username === targetUsername
      )
      expect(visibleAlert).toBeTruthy()
      expect(visibleAlert.message).toContain(sourceIp)
    } finally {
      app.set('trust proxy', originalTrustProxy)
      cleanup(state)
    }
  }, 30000)

  test('does not correlate a successful login below the failure threshold', async () => {
    const originalTrustProxy = app.get('trust proxy')
    const sourceIp = '203.0.113.' + (1 + crypto.randomInt(0, 200))
    const username = unique('below_threshold')
    const password = 'Strong_' + crypto.randomBytes(10).toString('hex')
    const state = {
      users: [],
      usernames: [username],
      sourceIps: [sourceIp],
      sessionIds: [],
    }

    app.set('trust proxy', 'loopback')

    try {
      const user = await createUser({ username, password, role: 'USER' })
      state.users.push(user)
      for (const failedUsername of [
        unique('small_a'),
        unique('small_b'),
        username,
        unique('small_c'),
      ]) {
        state.usernames.push(failedUsername)
        db.prepare(
          'INSERT INTO audit_logs (action, target_type, target_id, details_json) VALUES (?, ?, ?, ?)'
        ).run(
          'LOGIN_FAILED',
          'IP',
          sourceIp,
          JSON.stringify({
            username: failedUsername,
            userAgent: 'DecoyDesk-ThresholdTest/1.0',
          })
        )
      }

      const successful = await loginAs(username, password, sourceIp)
      expect(successful.status).toBe(200)
      state.sessionIds.push(successful.body.session.id)
      const detections = db
        .prepare(
          "SELECT id FROM detections WHERE session_id = ? AND rule_name = 'SUCCESSFUL_LOGIN_AFTER_IP_SPRAY'"
        )
        .all(successful.body.session.id)
      expect(detections).toHaveLength(0)
    } finally {
      app.set('trust proxy', originalTrustProxy)
      cleanup(state)
    }
  }, 20000)
})

afterAll(() => {
  if (originalCorrelationTestFlag === undefined) {
    delete process.env.ENABLE_LOGIN_CORRELATION_IN_TESTS
  } else {
    process.env.ENABLE_LOGIN_CORRELATION_IN_TESTS = originalCorrelationTestFlag
  }
  db.close()
})
