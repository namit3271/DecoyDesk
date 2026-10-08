const db = require('../db/init')

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ message: 'Authentication is required' })
    }

    if (!allowedRoles.includes(req.auth.role)) {
      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, details_json) VALUES (?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'ACCESS_DENIED',
        'ROLE',
        JSON.stringify({
          requiredRoles: allowedRoles,
          actualRole: req.auth.role,
        })
      )

      return res
        .status(403)
        .json({ message: 'You are not authorized to access this resource' })
    }

    next()
  }
}

module.exports = authorizeRoles
