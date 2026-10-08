const db = require('../db/init')

const LEVEL_ORDER = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
}

// Policy decides the response mode; it does not change the user's role.
function evaluatePolicy(session) {
  const policies = db
    .prepare(
      'SELECT id, name, min_risk_level, target_mode, priority, description FROM policies WHERE is_enabled = 1 ORDER BY priority DESC'
    )
    .all()

  const applicable = policies.find(
    (policy) =>
      LEVEL_ORDER[session.risk_level] >= LEVEL_ORDER[policy.min_risk_level]
  )

  if (!applicable) {
    return {
      policy: null,
      targetMode: session.mode,
      reason: 'No enabled policy matched the current session risk.',
    }
  }

  return {
    policy: applicable,
    targetMode: applicable.target_mode,
    reason: applicable.description,
  }
}

function evaluateSessionPolicy(sessionId) {
  const session = db
    .prepare(
      'SELECT id, role, risk_score, risk_level, mode, status FROM sessions WHERE id = ?'
    )
    .get(sessionId)

  if (!session) return null

  return {
    session,
    decision: evaluatePolicy(session),
  }
}

function applyPolicy(sessionId) {
  const result = evaluateSessionPolicy(sessionId)

  if (!result) return null

  const currentMode = result.session.mode
  const targetMode = result.decision.targetMode

  if (currentMode === targetMode) {
    return {
      ...result,
      changed: false,
    }
  }

  db.prepare(
    "UPDATE sessions SET mode = ?, last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
  ).run(targetMode, sessionId)

  db.prepare(
    'INSERT INTO audit_logs (session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?)'
  ).run(
    sessionId,
    'POLICY_MODE_CHANGE',
    'SESSION',
    sessionId,
    JSON.stringify({
      previousMode: currentMode,
      newMode: targetMode,
      policy: result.decision.policy?.name || null,
      riskLevel: result.session.risk_level,
      riskScore: result.session.risk_score,
      reason: result.decision.reason,
    })
  )

  return {
    ...result,
    changed: true,
    previousMode: currentMode,
    newMode: targetMode,
  }
}

module.exports = {
  evaluatePolicy,
  evaluateSessionPolicy,
  applyPolicy,
}
