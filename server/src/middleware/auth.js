const jwt = require('jsonwebtoken')
const db = require('../db/init')
const { jwtSecret, sessionIdleTimeoutMinutes } = require('../config')

function authenticateToken(req, res, next) {
  const authorization = req.get('authorization')

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication token is required' })
  }

  const token = authorization.slice(7)

  try {
    const payload = jwt.verify(token, jwtSecret)
    const session = db.prepare(
      'SELECT id, user_id, role, status, last_activity_at FROM sessions WHERE id = ?'
    ).get(payload.sessionId)

    if (!session || session.status !== 'ACTIVE' || session.user_id !== payload.sub) {
      return res.status(401).json({ message: 'Session is invalid or expired' })
    }

    const idleCheck = db.prepare(
      "SELECT (julianday('now') - julianday(?)) * 1440 AS idle_minutes"
    ).get(session.last_activity_at)

    if (idleCheck.idle_minutes > sessionIdleTimeoutMinutes) {
      db.prepare(
        "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
      ).run(session.id)

      return res.status(401).json({ message: 'Session expired due to inactivity' })
    }

    db.prepare(
      'UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = \'ACTIVE\''
    ).run(session.id)

    req.auth = {
      userId: payload.sub,
      username: payload.username,
      role: session.role,
      sessionId: payload.sessionId,
    }

    next()
  } catch {
    return res.status(401).json({ message: 'Invalid or expired authentication token' })
  }
}

module.exports = authenticateToken
