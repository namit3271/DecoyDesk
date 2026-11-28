const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const db = require('../db/init')
const {
  getSystemAlerts,
  acknowledgeSystemAlert,
  reviewSystemAlert,
} = require('../services/alertService')
const { terminateSession } = require('../services/sessionService')

const router = express.Router()

router.get(
  '/alerts',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const status =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : null

    if (status && !['OPEN', 'ACKNOWLEDGED', 'CLOSED'].includes(status)) {
      return res.status(400).json({ message: 'Invalid alert status filter' })
    }

    return res.json({
      alerts: getSystemAlerts(req.query.limit, status),
    })
  }
)

router.post(
  '/alerts/:alertId/acknowledge',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const alertId = Number(req.params.alertId)

    if (!Number.isInteger(alertId) || alertId < 1) {
      return res
        .status(400)
        .json({ message: 'alertId must be a positive integer' })
    }

    const alert = acknowledgeSystemAlert(alertId)

    if (!alert) {
      return res.status(404).json({ message: 'Open alert not found' })
    }

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      'ALERT_ACKNOWLEDGED',
      'ALERT',
      String(alert.id),
      JSON.stringify({
        severity: alert.severity,
        sessionId: alert.session_id,
        title: alert.title,
      })
    )

    return res.json({ alert })
  }
)

router.post(
  '/alerts/:alertId/review',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const alertId = Number(req.params.alertId)
    const outcome =
      typeof req.body?.outcome === 'string'
        ? req.body.outcome.trim().toUpperCase()
        : ''
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
    const allowedOutcomes = [
      'CONFIRMED_SUSPICIOUS',
      'BENIGN',
      'FALSE_POSITIVE',
      'NEEDS_FOLLOW_UP',
    ]

    if (!Number.isInteger(alertId) || alertId < 1) {
      return res
        .status(400)
        .json({ message: 'alertId must be a positive integer' })
    }

    if (!allowedOutcomes.includes(outcome)) {
      return res.status(400).json({ message: 'Select a valid review outcome' })
    }

    if (!note || note.length > 1000) {
      return res.status(400).json({
        message: 'A review note between 1 and 1000 characters is required',
      })
    }

    const result = reviewSystemAlert(
      alertId,
      req.auth.userId,
      req.auth.sessionId,
      outcome,
      note
    )

    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({ message: 'Alert not found' })
    }

    if (result.error === 'ALREADY_CLOSED') {
      return res.status(409).json({ message: 'This alert is already closed' })
    }

    if (result.error) {
      return res.status(409).json({ message: 'This alert cannot be reviewed' })
    }

    return res.json({ alert: result.alert })
  }
)

router.post(
  '/sessions/:sessionId/terminate',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const targetSessionId =
      typeof req.params.sessionId === 'string'
        ? req.params.sessionId.trim()
        : ''

    if (!targetSessionId) {
      return res.status(400).json({ message: 'sessionId is required' })
    }

    const result = terminateSession(
      targetSessionId,
      req.auth.userId,
      req.auth.sessionId
    )

    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({ message: 'Session not found' })
    }

    if (result.error === 'OWN_SESSION') {
      return res
        .status(400)
        .json({ message: 'You cannot terminate your current session' })
    }

    if (result.error === 'NOT_ACTIVE') {
      return res.status(409).json({ message: 'Session is already ended' })
    }

    return res.json(result)
  }
)

router.get(
  '/sessions',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const sessions = db
      .prepare(
        "SELECT s.id, s.user_id, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.role, s.risk_score, s.risk_level, s.mode, s.status, s.started_at, s.last_activity_at, s.is_simulation FROM sessions s JOIN users u ON u.id = s.user_id ORDER BY s.started_at DESC LIMIT 100"
      )
      .all()

    res.json({ sessions })
  }
)

module.exports = router
