const db = require('../db/init')

function terminateSession(targetSessionId, actorUserId, actorSessionId) {
  const session = db
    .prepare(
      'SELECT s.id, s.user_id, u.username, s.role, s.risk_score, s.risk_level, s.mode, s.status FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
    )
    .get(targetSessionId)

  if (!session) return { error: 'NOT_FOUND' }

  if (session.id === actorSessionId) return { error: 'OWN_SESSION' }

  if (session.status !== 'ACTIVE') return { error: 'NOT_ACTIVE', session }

  const transaction = db.transaction(() => {
    db.prepare(
      "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
    ).run(targetSessionId)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      actorUserId,
      actorSessionId,
      'SESSION_TERMINATED',
      'SESSION',
      targetSessionId,
      JSON.stringify({
        targetUserId: session.user_id,
        username: session.username,
        riskScore: session.risk_score,
        riskLevel: session.risk_level,
        mode: session.mode,
      })
    )
  })

  transaction()

  return {
    session: {
      ...session,
      status: 'ENDED',
    },
  }
}

module.exports = {
  terminateSession,
}
