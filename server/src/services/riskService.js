const db = require('../db/init')

// Risk is session-scoped and always stays inside the 0-100 boundary.
function clampScore(score) {
  return Math.max(0, Math.min(100, score))
}

function getRiskLevel(score) {
  if (score >= 80) return 'CRITICAL'
  if (score >= 60) return 'HIGH'
  if (score >= 30) return 'MEDIUM'
  return 'LOW'
}

function isLoopbackIp(ip) {
  if (!ip) return false

  const normalized = ip.replace('::ffff:', '')
  return normalized === '127.0.0.1' || normalized === '::1'
}

function assessInitialRisk(request, username) {
  let score = 5
  const reasons = [
    {
      signal: 'BASELINE',
      impact: 5,
      explanation: 'Every new session starts with a small baseline risk.',
    },
  ]

  const failedAttempts = db
    .prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_id = ? AND created_at >= datetime('now', '-5 minutes') AND created_at > COALESCE((SELECT MAX(created_at) FROM audit_logs WHERE action = 'LOGIN_SUCCESS' AND user_id = (SELECT id FROM users WHERE username = ?)), '1970-01-01 00:00:00')"
    )
    .get(username.trim(), username.trim())

  if (failedAttempts.count > 0) {
    const impact = Math.min(failedAttempts.count * 12, 60)
    score += impact
    reasons.push({
      signal: 'RECENT_FAILED_LOGINS',
      impact,
      evidence: failedAttempts.count,
      explanation:
        failedAttempts.count >= 5
          ? 'Five or more recent failed authentication attempts create strong credential-abuse context.'
          : 'Recent failed authentication attempts are included as contextual risk.',
    })
  }

  // Correlate failures by IP as well as by account to detect password
  // spraying across multiple usernames. Repeated failures for one account are
  // already scored above, so only add this signal when several accounts differ.
  const ipFailures = request.ip
    ? db
        .prepare(
          "SELECT details_json FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_type = 'IP' AND target_id = ? AND created_at >= datetime('now', '-15 minutes')"
        )
        .all(request.ip)
    : []
  const failedUsernames = new Set(
    ipFailures
      .map((entry) => {
        try {
          return JSON.parse(entry.details_json || '{}').username
        } catch {
          return null
        }
      })
      .filter(Boolean)
  )

  if (
    !isLoopbackIp(request.ip) &&
    ipFailures.length >= 5 &&
    failedUsernames.size >= 3
  ) {
    const impact = Math.min(25, 10 + (failedUsernames.size - 3) * 5)
    score += impact
    reasons.push({
      signal: 'IP_FAILED_LOGIN_BURST',
      impact,
      evidence: {
        failedAttempts: ipFailures.length,
        distinctUsernames: failedUsernames.size,
      },
      explanation:
        'Several usernames received failed login attempts from the same source IP in a short window.',
    })
  }

  const previousSession = db
    .prepare(
      'SELECT ip_address, user_agent FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?) ORDER BY started_at DESC LIMIT 1'
    )
    .get(username.trim())

  if (previousSession) {
    const currentUserAgent = request.get('user-agent') || null
    const ipChanged = previousSession.ip_address !== request.ip
    const userAgentChanged = previousSession.user_agent !== currentUserAgent

    // A single browser/device-context change is common in legitimate use.
    // Score individual signals modestly instead of treating either as a
    // high-confidence compromise on its own.
    if (ipChanged) {
      score += 10
      reasons.push({
        signal: 'IP_CONTEXT_CHANGED',
        impact: 10,
        explanation: 'The source IP differs from the account’s latest session.',
      })
    }

    if (userAgentChanged) {
      score += 5
      reasons.push({
        signal: 'CLIENT_CONTEXT_CHANGED',
        impact: 5,
        explanation:
          'The browser or client identifier differs from the account’s latest session.',
      })
    }
  }

  if (!isLoopbackIp(request.ip)) {
    score += 10
    reasons.push({
      signal: 'NON_LOCAL_CONTEXT',
      impact: 10,
      explanation:
        'The login request did not originate from the local demo context.',
    })
  }

  if (!request.get('user-agent')) {
    score += 5
    reasons.push({
      signal: 'MISSING_USER_AGENT',
      impact: 5,
      explanation: 'Missing client context slightly increases uncertainty.',
    })
  }

  const finalScore = clampScore(score)

  return {
    score: finalScore,
    level: getRiskLevel(finalScore),
    reasons,
  }
}

function applyDetectionRisk(sessionId, detection) {
  const session = db
    .prepare(
      "SELECT id, risk_score, risk_level FROM sessions WHERE id = ? AND status = 'ACTIVE'"
    )
    .get(sessionId)

  if (!session) return null

  const newScore = clampScore(session.risk_score + detection.risk_impact)
  const newLevel = getRiskLevel(newScore)
  const reasons = [
    {
      source: 'DETECTION',
      detectionId: detection.id,
      ruleName: detection.rule_name,
      impact: detection.risk_impact,
      explanation:
        'Risk increased because the detection engine produced a finding.',
    },
  ]

  const transaction = db.transaction(() => {
    db.prepare(
      "UPDATE sessions SET risk_score = ?, risk_level = ?, last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
    ).run(newScore, newLevel, sessionId)

    db.prepare(
      "INSERT INTO risk_assessments (session_id, stage, risk_score, risk_level, reasons_json) VALUES (?, 'CONTINUOUS', ?, ?, ?)"
    ).run(sessionId, newScore, newLevel, JSON.stringify(reasons))

    db.prepare(
      'INSERT INTO audit_logs (session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?)'
    ).run(
      sessionId,
      'RISK_UPDATED',
      'SESSION',
      sessionId,
      JSON.stringify({
        previousScore: session.risk_score,
        previousLevel: session.risk_level,
        newScore,
        newLevel,
        detectionId: detection.id,
        ruleName: detection.rule_name,
        impact: detection.risk_impact,
      })
    )
  })

  transaction()

  return {
    previousScore: session.risk_score,
    previousLevel: session.risk_level,
    score: newScore,
    level: newLevel,
    reasons,
  }
}

function getSessionRisk(sessionId) {
  const session = db
    .prepare(
      'SELECT id, risk_score, risk_level, mode, status FROM sessions WHERE id = ?'
    )
    .get(sessionId)

  if (!session) return null

  const timeline = db
    .prepare(
      'SELECT id, stage, risk_score, risk_level, reasons_json, created_at FROM risk_assessments WHERE session_id = ? ORDER BY id DESC LIMIT 100'
    )
    .all(sessionId)

  return {
    session: session,
    timeline,
  }
}

module.exports = {
  assessInitialRisk,
  applyDetectionRisk,
  getSessionRisk,
  getRiskLevel,
}
