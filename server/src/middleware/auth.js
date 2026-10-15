const jwt = require('jsonwebtoken')
const db = require('../db/init')
const {
  jwtSecret,
  sessionIdleTimeoutMinutes,
  sessionAbsoluteTimeoutMinutes,
} = require('../config')
const { isAdminMfaEnabled } = require('../services/adminMfaService')

function shouldEnforceAdminMfa() {
  return (
    process.env.NODE_ENV !== 'test' ||
    process.env.ENABLE_ADMIN_MFA_IN_TESTS === '1'
  )
}

function authenticateToken(req, res, next) {
  const authorization = req.get('authorization')

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication token is required' })
  }

  const token = authorization.slice(7)

  try {
    const payload = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'decoydesk-api',
      audience: 'decoydesk-desktop',
    })
    const session = db
      .prepare(
        'SELECT s.id, s.user_id, s.role, s.status, s.started_at, s.last_activity_at, u.is_active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
      )
      .get(payload.sessionId)

    if (
      !session ||
      session.status !== 'ACTIVE' ||
      session.user_id !== payload.sub
    ) {
      return res.status(401).json({ message: 'Session is invalid or expired' })
    }

    if (session.is_active !== 1) {
      db.prepare(
        "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
      ).run(session.id)

      return res.status(401).json({ message: 'Account is inactive' })
    }

    if (
      session.role === 'ADMIN' &&
      shouldEnforceAdminMfa() &&
      !isAdminMfaEnabled(session.user_id)
    ) {
      return res.status(401).json({
        message:
          'Administrator authenticator setup is required before using this session.',
      })
    }

    const lifetimeCheck = db
      .prepare("SELECT (julianday('now') - julianday(?)) * 1440 AS age_minutes")
      .get(session.started_at)

    if (lifetimeCheck.age_minutes > sessionAbsoluteTimeoutMinutes) {
      db.prepare(
        "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
      ).run(session.id)

      return res
        .status(401)
        .json({ message: 'Session expired due to its maximum lifetime' })
    }

    const idleCheck = db
      .prepare(
        "SELECT (julianday('now') - julianday(?)) * 1440 AS idle_minutes"
      )
      .get(session.last_activity_at)

    if (idleCheck.idle_minutes > sessionIdleTimeoutMinutes) {
      db.prepare(
        "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
      ).run(session.id)

      return res
        .status(401)
        .json({ message: 'Session expired due to inactivity' })
    }

    db.prepare(
      "UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
    ).run(session.id)

    req.auth = {
      userId: payload.sub,
      username: payload.username,
      role: session.role,
      sessionId: payload.sessionId,
    }

    next()
  } catch {
    return res
      .status(401)
      .json({ message: 'Invalid or expired authentication token' })
  }
}

module.exports = authenticateToken
