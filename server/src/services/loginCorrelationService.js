const db = require('../db/init')
const { applyDetectionRisk } = require('./riskService')
const { applyPolicy } = require('./policyService')
const { createDetectionAlert } = require('./alertService')

const CORRELATION_WINDOW_MINUTES = 15
const MIN_FAILED_ATTEMPTS = 5
const MIN_DISTINCT_USERNAMES = 3

function parseUsername(detailsJson) {
  try {
    const username = JSON.parse(detailsJson || '{}').username
    return typeof username === 'string' && username.trim()
      ? username.trim()
      : null
  } catch {
    return null
  }
}

/**
 * Correlate a completed login with recent failed logins from the same source IP.
 * Only the IP-scoped LOGIN_FAILED audit rows are counted, avoiding the account
 * and IP duplicate records for each failed attempt. Passwords are never stored
 * in the evidence.
 */
function correlateSuccessfulLoginAfterIpSpray({
  user,
  sessionId,
  sourceIp,
  successfulLoginAuditId,
}) {
  // The complete acceptance suite shares a disposable DB and localhost IP across
  // many tests. Keep this correlation opt-in there so unrelated tests cannot
  // contaminate one another; the dedicated integration test explicitly enables it.
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.ENABLE_LOGIN_CORRELATION_IN_TESTS !== '1'
  ) {
    return null
  }

  const successAuditId = Number(successfulLoginAuditId)
  if (
    !user?.id ||
    !user?.username ||
    !sessionId ||
    typeof sourceIp !== 'string' ||
    !sourceIp.trim() ||
    !Number.isSafeInteger(successAuditId) ||
    successAuditId < 1
  ) {
    return null
  }

  const rule = db
    .prepare(
      "SELECT id, name, risk_impact FROM detection_rules WHERE name = 'SUCCESSFUL_LOGIN_AFTER_IP_SPRAY' AND is_enabled = 1"
    )
    .get()
  if (!rule) return null

  const recentFailures = db
    .prepare(
      "SELECT id, details_json FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_type = 'IP' AND target_id = ? AND id < ? AND created_at >= datetime('now', ?) ORDER BY id ASC"
    )
    .all(
      sourceIp,
      successAuditId,
      '-' + CORRELATION_WINDOW_MINUTES + ' minutes'
    )

  if (recentFailures.length < MIN_FAILED_ATTEMPTS) return null

  const attemptedUsernames = new Map()
  for (const failure of recentFailures) {
    const username = parseUsername(failure.details_json)
    if (username) attemptedUsernames.set(username.toLowerCase(), username)
  }

  if (attemptedUsernames.size < MIN_DISTINCT_USERNAMES) return null

  const failedUsernames = Array.from(attemptedUsernames.values())
  const evidence = {
    sourceIp,
    successfulUsername: user.username,
    successfulUserId: user.id,
    failedAttempts: recentFailures.length,
    distinctUsernames: attemptedUsernames.size,
    failedUsernames: failedUsernames.slice(0, 20),
    windowMinutes: CORRELATION_WINDOW_MINUTES,
    correlatedAt: new Date().toISOString(),
  }

  // Persist the detection and its investigation timeline record together so an
  // admin can trace the alert back to the same source IP and account.
  const detection = db.transaction(() => {
    const result = db
      .prepare(
        'INSERT INTO detections (session_id, rule_id, rule_name, evidence_json, risk_impact) VALUES (?, ?, ?, ?, ?)'
      )
      .run(
        sessionId,
        rule.id,
        rule.name,
        JSON.stringify(evidence),
        rule.risk_impact
      )

    const inserted = db
      .prepare(
        'SELECT id, session_id, rule_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE id = ?'
      )
      .get(result.lastInsertRowid)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      user.id,
      sessionId,
      'LOGIN_CORRELATED_IP_SPRAY',
      'IP',
      sourceIp,
      JSON.stringify({
        ...evidence,
        detectionId: inserted.id,
      })
    )

    return inserted
  })()

  const riskUpdate = applyDetectionRisk(sessionId, detection)
  if (riskUpdate) applyPolicy(sessionId)
  const alert = createDetectionAlert(
    sessionId,
    detection,
    riskUpdate || { level: 'HIGH' }
  )

  return { detection, riskUpdate, alert, evidence }
}

module.exports = { correlateSuccessfulLoginAfterIpSpray }
