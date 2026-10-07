const db = require('../db/init')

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

  const failedAttempts = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'LOGIN_FAILED' AND target_id = ? AND created_at >= datetime('now', '-5 minutes')"
  ).get(username.trim())

  if (failedAttempts.count > 0) {
    const impact = Math.min(failedAttempts.count * 10, 30)
    score += impact
    reasons.push({
      signal: 'RECENT_FAILED_LOGINS',
      impact,
      evidence: failedAttempts.count,
      explanation: 'Recent failed authentication attempts are included as contextual risk.',
    })
  }

  if (!isLoopbackIp(request.ip)) {
    score += 10
    reasons.push({
      signal: 'NON_LOCAL_CONTEXT',
      impact: 10,
      explanation: 'The login request did not originate from the local demo context.',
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

module.exports = {
  assessInitialRisk,
  getRiskLevel,
}
