const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { getInvestigation } = require('../services/investigationService')
const { resolveTargetSessionId } = require('../services/sessionScope')

const router = express.Router()

router.get(
  '/',
  authenticateToken,
  authorizeRoles('ANALYST', 'ADMIN'),
  (req, res) => {
    const sessionId = resolveTargetSessionId(req)

    if (!sessionId) {
      return res
        .status(404)
        .json({ message: 'Requested session was not found' })
    }

    if (sessionId !== req.auth.sessionId) {
      const db = require('../db/init')
      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'SESSION_INVESTIGATION_VIEW',
        'SESSION',
        sessionId,
        JSON.stringify({ requestedSessionId: sessionId })
      )
    }

    return res.json(
      getInvestigation(sessionId, {
        search: req.query.search,
        eventType: req.query.eventType,
        severity: req.query.severity,
      })
    )
  }
)

module.exports = router
