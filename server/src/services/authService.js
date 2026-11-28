const bcrypt = require('bcrypt')
const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const db = require('../db/init')
const { jwtSecret, jwtExpiresIn } = require('../config')
const { assessInitialRisk } = require('./riskService')
const { evaluatePolicy } = require('./policyService')
const { applyPolicy } = require('./policyService')

// Use a process-local dummy hash for unknown/inactive users so credential
// failures still pay a bcrypt comparison cost and reveal less via timing.
let dummyPasswordHashPromise
function getDummyPasswordHash() {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = bcrypt.hash(
      crypto.randomBytes(32).toString('hex'),
      12
    )
  }
  return dummyPasswordHashPromise
}

async function createUser({ username, password, role = 'USER' }) {
  const passwordHash = await bcrypt.hash(password, 12)

  const result = db
    .prepare(
      'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)'
    )
    .run(username.trim(), passwordHash, role)

  return db
    .prepare(
      'SELECT id, username, role, is_active, created_at FROM users WHERE id = ?'
    )
    .get(result.lastInsertRowid)
}

async function authenticateUser(username, password) {
  const user = db
    .prepare(
      'SELECT id, username, password_hash, role, is_active FROM users WHERE username = ?'
    )
    .get(username.trim())

  const passwordHash = user?.password_hash || (await getDummyPasswordHash())
  const matches = await bcrypt.compare(password, passwordHash)
  if (!user || user.is_active !== 1 || !matches) return null
  return user
}

function createSession(user, request, { isSimulation = false } = {}) {
  const riskAssessment = assessInitialRisk(request, user.username)
  const initialPolicy = evaluatePolicy({
    risk_level: riskAssessment.level,
    mode: 'NORMAL',
  })
  const initialMode = initialPolicy.targetMode || 'NORMAL'
  const sessionId = crypto.randomUUID()

  const createSessionTransaction = db.transaction(() => {
    db.prepare(
      "INSERT INTO sessions (id, user_id, role, risk_score, risk_level, mode, status, ip_address, user_agent, last_activity_at, is_simulation) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, CURRENT_TIMESTAMP, ?)"
    ).run(
      sessionId,
      user.id,
      user.role,
      riskAssessment.score,
      riskAssessment.level,
      initialMode,
      request.ip,
      request.get('user-agent') || null,
      isSimulation ? 1 : 0
    )

    db.prepare(
      "INSERT INTO risk_assessments (session_id, stage, risk_score, risk_level, reasons_json) VALUES (?, 'INITIAL', ?, ?, ?)"
    ).run(
      sessionId,
      riskAssessment.score,
      riskAssessment.level,
      JSON.stringify(riskAssessment.reasons)
    )

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      user.id,
      sessionId,
      'INITIAL_RISK_ASSESSMENT',
      'SESSION',
      sessionId,
      JSON.stringify({
        ...riskAssessment,
        policy: {
          name: initialPolicy.policy?.name || null,
          mode: initialMode,
        },
      })
    )
  })

  createSessionTransaction()

  applyPolicy(sessionId)

  return db
    .prepare(
      'SELECT id, role, risk_score, risk_level, mode, status, started_at, is_simulation FROM sessions WHERE id = ?'
    )
    .get(sessionId)
}

function createToken(user, session) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
      sessionId: session.id,
    },
    jwtSecret,
    {
      algorithm: 'HS256',
      issuer: 'decoydesk-api',
      audience: 'decoydesk-desktop',
      expiresIn: jwtExpiresIn,
    }
  )
}

function endSession(sessionId) {
  db.prepare(
    "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
  ).run(sessionId)
}

module.exports = {
  createUser,
  authenticateUser,
  createSession,
  createToken,
  endSession,
}
