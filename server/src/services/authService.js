const bcrypt = require('bcrypt')
const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const db = require('../db/init')
const { jwtSecret, jwtExpiresIn } = require('../config')

async function createUser({ username, password, role = 'USER' }) {
  const passwordHash = await bcrypt.hash(password, 12)

  const result = db.prepare(
    'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)'
  ).run(username.trim(), passwordHash, role)

  return db.prepare(
    'SELECT id, username, role, is_active, created_at FROM users WHERE id = ?'
  ).get(result.lastInsertRowid)
}

async function authenticateUser(username, password) {
  const user = db.prepare(
    'SELECT id, username, password_hash, role, is_active FROM users WHERE username = ?'
  ).get(username.trim())

  if (!user || user.is_active !== 1) return null

  const matches = await bcrypt.compare(password, user.password_hash)
  return matches ? user : null
}

function createSession(user, request) {
  const sessionId = crypto.randomUUID()

  db.prepare(
    'INSERT INTO sessions (id, user_id, role, risk_score, risk_level, mode, status, ip_address, user_agent, last_activity_at) VALUES (?, ?, ?, 0, \'LOW\', \'NORMAL\', \'ACTIVE\', ?, ?, CURRENT_TIMESTAMP)'
  ).run(
    sessionId,
    user.id,
    user.role,
    request.ip,
    request.get('user-agent') || null
  )

  return db.prepare(
    'SELECT id, role, risk_score, risk_level, mode, status, started_at FROM sessions WHERE id = ?'
  ).get(sessionId)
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
    { expiresIn: jwtExpiresIn }
  )
}

function endSession(sessionId) {
  db.prepare(
    'UPDATE sessions SET status = \'ENDED\', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = \'ACTIVE\''
  ).run(sessionId)
}

module.exports = {
  createUser,
  authenticateUser,
  createSession,
  createToken,
  endSession,
}
