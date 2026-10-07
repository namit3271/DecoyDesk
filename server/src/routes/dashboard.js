const express = require('express')
const authenticateToken = require('../middleware/auth')
const db = require('../db/init')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  const session = db.prepare(
    'SELECT id, role, risk_score, risk_level, mode, status, started_at, last_activity_at FROM sessions WHERE id = ? AND user_id = ?'
  ).get(req.auth.sessionId, req.auth.userId)

  if (!session) {
    return res.status(404).json({ message: 'Active session dashboard not found' })
  }

  const eventStats = db.prepare(
    'SELECT event_type AS type, COUNT(*) AS count FROM events WHERE session_id = ? GROUP BY event_type ORDER BY count DESC'
  ).all(session.id)

  const detectionStats = db.prepare(
    'SELECT rule_name AS rule, COUNT(*) AS count, MAX(created_at) AS last_seen FROM detections WHERE session_id = ? GROUP BY rule_name ORDER BY count DESC'
  ).all(session.id)

  const openAlerts = db.prepare(
    "SELECT COUNT(*) AS count FROM alerts WHERE session_id = ? AND status = 'OPEN'"
  ).get(session.id).count

  const recentEvents = db.prepare(
    'SELECT id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 20'
  ).all(session.id)

  const recentDetections = db.prepare(
    'SELECT id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE session_id = ? ORDER BY id DESC LIMIT 10'
  ).all(session.id)

  const recentAlerts = db.prepare(
    'SELECT id, severity, title, message, status, created_at FROM alerts WHERE session_id = ? ORDER BY id DESC LIMIT 10'
  ).all(session.id)

  const riskTimeline = db.prepare(
    'SELECT id, stage, risk_score, risk_level, reasons_json, created_at FROM risk_assessments WHERE session_id = ? ORDER BY id ASC LIMIT 50'
  ).all(session.id)

  return res.json({
    session,
    summary: {
      eventCount: db.prepare(
        'SELECT COUNT(*) AS count FROM events WHERE session_id = ?'
      ).get(session.id).count,
      detectionCount: db.prepare(
        'SELECT COUNT(*) AS count FROM detections WHERE session_id = ?'
      ).get(session.id).count,
      openAlertCount: openAlerts,
    },
    eventStats,
    detectionStats,
    recentEvents,
    recentDetections,
    recentAlerts,
    riskTimeline,
  })
})

module.exports = router
