const db = require('../db/init')

function resolveTargetSessionId(req) {
  if (req.auth.role === 'USER') {
    return req.auth.sessionId
  }

  const requested =
    typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : ''

  const targetSessionId = requested || req.auth.sessionId

  const session = db
    .prepare('SELECT id FROM sessions WHERE id = ?')
    .get(targetSessionId)

  return session ? targetSessionId : null
}

module.exports = {
  resolveTargetSessionId,
}
