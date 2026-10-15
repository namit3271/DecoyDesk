const db = require('../db/init')

function logAccessDecision(req, action, details) {
  db.prepare(
    'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    req.auth?.userId || null,
    req.auth?.sessionId || null,
    action,
    'SECURITY_CONTROL',
    req.path,
    JSON.stringify(details)
  )
}

// Role authorization is kept separate from session-risk policy. Read-only
// investigation and monitoring must remain available when a session is
// elevated, otherwise the administrator cannot inspect why it is elevated.
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ message: 'Authentication is required' })
    }

    if (!allowedRoles.includes(req.auth.role)) {
      logAccessDecision(req, 'ACCESS_DENIED', {
        reason: 'ROLE_NOT_ALLOWED',
        requiredRoles: allowedRoles,
        actualRole: req.auth.role,
      })

      return res.status(403).json({
        message: 'You are not authorized to access this resource',
      })
    }

    return next()
  }
}

// Apply this middleware only to high-impact administrator changes (account,
// role, asset, rule and policy mutations). It intentionally does not block
// dashboard, alert viewing, sessions, replay or evidence review.
function shouldEnforceRecentAdminMfa() {
  return (
    process.env.NODE_ENV !== 'test' ||
    process.env.ENABLE_ADMIN_MFA_IN_TESTS === '1'
  )
}

function requireTrustedAdminSession(req, res, next) {
  if (!req.auth || req.auth.role !== 'ADMIN') {
    return res.status(403).json({
      message: 'Administrator access is required',
    })
  }

  const session = db
    .prepare(
      'SELECT risk_score, risk_level, mode, status FROM sessions WHERE id = ? AND user_id = ?'
    )
    .get(req.auth.sessionId, req.auth.userId)

  const restricted =
    !session ||
    session.status !== 'ACTIVE' ||
    session.risk_level !== 'LOW' ||
    session.mode !== 'NORMAL'

  if (restricted) {
    logAccessDecision(req, 'ADMIN_CONTROL_BLOCKED', {
      reason: !session
        ? 'SESSION_NOT_FOUND'
        : session.status !== 'ACTIVE'
          ? 'SESSION_NOT_ACTIVE'
          : 'ADMIN_CONTROLS_REQUIRE_LOW_RISK_NORMAL_SESSION',
      riskScore: session?.risk_score ?? null,
      riskLevel: session?.risk_level ?? null,
      mode: session?.mode ?? null,
    })

    return res.status(403).json({
      message:
        'High-impact administrator changes require an active LOW-risk NORMAL session. Read-only monitoring remains available.',
    })
  }

  if (shouldEnforceRecentAdminMfa()) {
    const mfaWindowMinutes = Math.max(
      1,
      Number(process.env.ADMIN_STEP_UP_MFA_WINDOW_MINUTES) || 10
    )
    const recentVerification = db
      .prepare(
        "SELECT id FROM audit_logs WHERE user_id = ? AND session_id = ? AND action = 'ADMIN_MFA_VERIFIED' AND created_at >= datetime('now', ?) LIMIT 1"
      )
      .get(
        req.auth.userId,
        req.auth.sessionId,
        '-' + mfaWindowMinutes + ' minutes'
      )

    if (!recentVerification) {
      logAccessDecision(req, 'ADMIN_STEP_UP_MFA_REQUIRED', {
        reason: 'RECENT_MFA_VERIFICATION_MISSING',
        windowMinutes: mfaWindowMinutes,
      })

      return res.status(403).json({
        code: 'ADMIN_STEP_UP_MFA_REQUIRED',
        message:
          'Recent administrator MFA verification is required. Sign out and sign in again with your authenticator, then retry this high-impact change.',
      })
    }
  }

  return next()
}

authorizeRoles.requireTrustedAdminSession = requireTrustedAdminSession

module.exports = authorizeRoles
