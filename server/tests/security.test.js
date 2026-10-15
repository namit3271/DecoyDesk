const crypto = require('crypto')
const path = require('path')
const { spawnSync } = require('child_process')
const jwt = require('jsonwebtoken')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')
const { jwtSecret, sessionAbsoluteTimeoutMinutes } = require('../src/config')
const { assessInitialRisk } = require('../src/services/riskService')
const authorizeRoles = require('../src/middleware/authorize')
const requireTrustedAdminSession = authorizeRoles.requireTrustedAdminSession

async function login(username, password) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username, password })

  expect(response.status).toBe(200)
  return response.body
}

test('security headers are enabled and Express fingerprinting is disabled', async () => {
  const response = await request(app).get('/api/health')

  expect(response.status).toBe(200)
  expect(response.headers['x-content-type-options']).toBe('nosniff')
  expect(response.headers['content-security-policy']).toMatch(
    /default-src 'self'/i
  )
  expect(response.headers['content-security-policy']).toMatch(
    /object-src 'none'/i
  )
  expect(response.headers['x-powered-by']).toBeUndefined()
  expect(response.headers['cache-control']).toMatch(/no-store/i)
  expect(response.headers.pragma).toBe('no-cache')
  expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i)
})

test('Electron custom origin is explicitly allowed by CORS', async () => {
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'decoydesk://app')

  expect(response.status).toBe(200)
  expect(response.headers['access-control-allow-origin']).toBe(
    'decoydesk://app'
  )
})

test('unapproved browser origin is rejected', async () => {
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'https://evil.example')

  expect(response.status).toBe(403)
  expect(response.body.message).toMatch(/origin is not allowed/i)
})

test('event endpoint rejects an out-of-range risk impact', async () => {
  const password = 'Test_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'security_event_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'ADMIN',
  })

  try {
    const loginData = await login(user.username, password)
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', 'Bearer ' + loginData.token)
      .send({
        eventType: 'USER_ACTION',
        action: 'INVALID_RISK',
        riskImpact: 101,
        details: {},
      })

    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/between -100 and 100/i)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('production configuration rejects wildcard CORS', () => {
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      "process.env.NODE_ENV='production'; process.env.JWT_SECRET='jwt-secret-for-config-test-32chars'; process.env.TOTP_ENCRYPTION_KEY='totp-encryption-key-for-config-test-32chars'; process.env.ADMIN_MFA_SETUP_KEY='bootstrap-key-for-config-test-32chars'; process.env.CORS_ORIGINS='*'; require('./src/config')",
    ],
    { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' }
  )

  expect(result.status).not.toBe(0)
  expect(result.stderr).toMatch(
    /CORS_ORIGINS must not contain a wildcard in production/i
  )
})

test('production configuration rejects missing or short critical secrets', () => {
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      "process.env.NODE_ENV='production'; process.env.TOTP_ENCRYPTION_KEY='totp-encryption-key-for-config-test-32chars'; process.env.ADMIN_MFA_SETUP_KEY='bootstrap-key-for-config-test-32chars'; require('./src/config')",
    ],
    { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' }
  )

  expect(result.status).not.toBe(0)
  expect(result.stderr).toMatch(
    /JWT_SECRET must be configured with at least 32 characters/i
  )
})

test('token signed for a different audience cannot authenticate', async () => {
  const password = 'Test_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'security_audience_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'USER',
  })

  try {
    const loginData = await login(user.username, password)
    const payload = jwt.decode(loginData.token)
    const wrongAudienceToken = jwt.sign(
      {
        sub: payload.sub,
        username: payload.username,
        role: payload.role,
        sessionId: payload.sessionId,
      },
      jwtSecret,
      {
        algorithm: 'HS256',
        issuer: 'decoydesk-api',
        audience: 'untrusted-client',
        expiresIn: '1h',
      }
    )
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + wrongAudienceToken)

    expect(response.status).toBe(401)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('credential validation rejects oversized values', async () => {
  const response = await request(app)
    .post('/api/auth/register')
    .send({
      username: 'u'.repeat(51),
      password: 'p'.repeat(8),
    })

  expect(response.status).toBe(400)
  expect(response.body.message).toMatch(/between 3 and 50/i)
})

test('account-scoped limiter throttles repeated bad passwords for one username', async () => {
  const password = 'Strong_' + crypto.randomBytes(8).toString('hex')
  const user = await createUser({
    username: 'account_limit_' + crypto.randomBytes(5).toString('hex'),
    password,
    role: 'USER',
  })

  try {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const failed = await request(app)
        .post('/api/auth/login')
        .send({
          username: user.username,
          password: 'Wrong_' + crypto.randomBytes(5).toString('hex'),
        })
      expect(failed.status).toBe(401)
    }

    const throttled = await request(app)
      .post('/api/auth/login')
      .send({
        username: user.username,
        password: 'Wrong_' + crypto.randomBytes(5).toString('hex'),
      })

    expect(throttled.status).toBe(429)
    expect(throttled.body.message).toMatch(/failed attempts for this account/i)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}, 20000)

test('IP risk correlation detects failures spread across usernames', async () => {
  const password = 'Strong_' + crypto.randomBytes(8).toString('hex')
  const user = await createUser({
    username: 'ip_risk_target_' + crypto.randomBytes(5).toString('hex'),
    password,
    role: 'USER',
  })
  const sourceIp = '203.0.113.77'
  const usernames = ['acct-a', 'acct-b', 'acct-c', 'acct-a', 'acct-d']

  try {
    for (const username of usernames) {
      db.prepare(
        'INSERT INTO audit_logs (action, target_type, target_id, details_json) VALUES (?, ?, ?, ?)'
      ).run(
        'LOGIN_FAILED',
        'IP',
        sourceIp,
        JSON.stringify({ username, userAgent: 'Risk-Test/1.0' })
      )
    }

    const assessment = assessInitialRisk(
      { ip: sourceIp, get: () => 'Risk-Test/1.0' },
      user.username
    )

    expect(assessment.reasons.map((reason) => reason.signal)).toContain(
      'IP_FAILED_LOGIN_BURST'
    )
    const ipSignal = assessment.reasons.find(
      (reason) => reason.signal === 'IP_FAILED_LOGIN_BURST'
    )
    expect(ipSignal.evidence.failedAttempts).toBe(5)
    expect(ipSignal.evidence.distinctUsernames).toBe(4)
  } finally {
    db.prepare(
      "DELETE FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_type = 'IP' AND target_id = ?"
    ).run(sourceIp)
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('absolute session lifetime expires a token even if the session was recently active', async () => {
  const password = 'Strong_' + crypto.randomBytes(8).toString('hex')
  const user = await createUser({
    username: 'absolute_expiry_' + crypto.randomBytes(5).toString('hex'),
    password,
    role: 'USER',
  })

  try {
    const loginData = await login(user.username, password)
    db.prepare(
      "UPDATE sessions SET started_at = datetime('now', ?), last_activity_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(
      '-' + (sessionAbsoluteTimeoutMinutes + 1) + ' minutes',
      loginData.session.id
    )

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + loginData.token)

    expect(response.status).toBe(401)
    expect(response.body.message).toMatch(/maximum lifetime/i)
    expect(
      db
        .prepare('SELECT status FROM sessions WHERE id = ?')
        .get(loginData.session.id).status
    ).toBe('ENDED')
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('high-impact admin middleware requires recent MFA outside test mode', async () => {
  const password = 'Strong_' + crypto.randomBytes(8).toString('hex')
  const user = await createUser({
    username: 'stepup_admin_' + crypto.randomBytes(5).toString('hex'),
    password,
    role: 'ADMIN',
  })
  const originalNodeEnv = process.env.NODE_ENV

  try {
    const loginData = await login(user.username, password)
    const req = {
      auth: {
        userId: user.id,
        sessionId: loginData.session.id,
        role: 'ADMIN',
      },
      path: '/users/test/status',
    }
    const runGuard = () => {
      const result = { statusCode: null, body: null, nextCalled: false }
      const res = {
        status(code) {
          result.statusCode = code
          return this
        },
        json(body) {
          result.body = body
          return this
        },
      }
      requireTrustedAdminSession(req, res, () => {
        result.nextCalled = true
      })
      return result
    }

    process.env.NODE_ENV = 'production'
    const denied = runGuard()
    expect(denied.statusCode).toBe(403)
    expect(denied.body.code).toBe('ADMIN_STEP_UP_MFA_REQUIRED')

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      user.id,
      loginData.session.id,
      'ADMIN_MFA_VERIFIED',
      'SESSION',
      loginData.session.id,
      JSON.stringify({ method: 'TOTP' })
    )

    const verified = runGuard()
    expect(verified.nextCalled).toBe(true)
    expect(verified.statusCode).toBeNull()
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalNodeEnv
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

afterAll(() => {
  db.close()
})
