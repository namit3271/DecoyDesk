const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const db = require('../db/init')

const router = express.Router()

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const session = db
    .prepare(
      'SELECT id, role, risk_score, risk_level, mode, status, started_at, last_activity_at FROM sessions WHERE id = ? AND user_id = ?'
    )
    .get(req.auth.sessionId, req.auth.userId)

  if (!session) {
    return res
      .status(404)
      .json({ message: 'Active session dashboard not found' })
  }

  const eventStats = db
    .prepare(
      'SELECT event_type AS type, COUNT(*) AS count FROM events WHERE session_id = ? GROUP BY event_type ORDER BY count DESC'
    )
    .all(session.id)

  const detectionStats = db
    .prepare(
      'SELECT rule_name AS rule, COUNT(*) AS count, MAX(created_at) AS last_seen FROM detections WHERE session_id = ? GROUP BY rule_name ORDER BY count DESC'
    )
    .all(session.id)

  const openAlerts = db
    .prepare(
      "SELECT COUNT(*) AS count FROM alerts WHERE session_id = ? AND status = 'OPEN'"
    )
    .get(session.id).count

  const recentEvents = db
    .prepare(
      'SELECT id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 20'
    )
    .all(session.id)

  const recentDetections = db
    .prepare(
      'SELECT id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE session_id = ? ORDER BY id DESC LIMIT 10'
    )
    .all(session.id)

  const recentAlerts = db
    .prepare(
      'SELECT id, severity, title, message, status, created_at FROM alerts WHERE session_id = ? ORDER BY id DESC LIMIT 10'
    )
    .all(session.id)

  const riskTimeline = db
    .prepare(
      'SELECT id, stage, risk_score, risk_level, reasons_json, created_at FROM risk_assessments WHERE session_id = ? ORDER BY id ASC LIMIT 50'
    )
    .all(session.id)

  const role = req.auth.role
  const global =
    role === 'USER'
      ? null
      : {
          activeSessions: db
            .prepare(
              "SELECT COUNT(*) AS count FROM sessions WHERE status = 'ACTIVE' AND is_simulation = 0"
            )
            .get().count,
          highRiskSessions: db
            .prepare(
              "SELECT COUNT(*) AS count FROM sessions WHERE status = 'ACTIVE' AND is_simulation = 0 AND risk_level IN ('HIGH', 'CRITICAL')"
            )
            .get().count,
          openAlerts: db
            .prepare(
              "SELECT COUNT(*) AS count FROM alerts a JOIN sessions s ON s.id = a.session_id WHERE a.status = 'OPEN' AND s.is_simulation = 0"
            )
            .get().count,
          detections24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM detections d JOIN sessions s ON s.id = d.session_id WHERE d.created_at >= datetime('now', '-1 day') AND s.is_simulation = 0"
            )
            .get().count,
          events24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM events e JOIN sessions s ON s.id = e.session_id WHERE e.created_at >= datetime('now', '-1 day') AND s.is_simulation = 0"
            )
            .get().count,
          deceptionSessions: db
            .prepare(
              "SELECT COUNT(*) AS count FROM sessions WHERE status = 'ACTIVE' AND is_simulation = 0 AND mode = 'DECEPTION'"
            )
            .get().count,
          riskDistribution: db
            .prepare(
              "SELECT risk_level AS level, COUNT(*) AS count FROM sessions WHERE status = 'ACTIVE' AND is_simulation = 0 GROUP BY risk_level"
            )
            .all(),
          topRiskSessions: db
            .prepare(
              'SELECT s.id, u.username, s.role, s.risk_score, s.risk_level, s.mode, s.status, s.last_activity_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.is_simulation = 0 ORDER BY s.risk_score DESC, s.last_activity_at DESC LIMIT 8'
            )
            .all(),
          recentSystemAlerts: db
            .prepare(
              'SELECT a.id, a.session_id, a.severity, a.title, a.message, a.status, a.created_at, u.username FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id WHERE s.is_simulation = 0 ORDER BY a.id DESC LIMIT 8'
            )
            .all(),
          recentSystemDetections: db
            .prepare(
              'SELECT d.id, d.session_id, d.rule_name, d.risk_impact, d.created_at, u.username FROM detections d JOIN sessions s ON s.id = d.session_id JOIN users u ON u.id = s.user_id WHERE s.is_simulation = 0 ORDER BY d.id DESC LIMIT 8'
            )
            .all(),
          detectionFrequency: db
            .prepare(
              "SELECT d.rule_name AS rule, COUNT(*) AS count FROM detections d JOIN sessions s ON s.id = d.session_id WHERE d.created_at >= datetime('now', '-1 day') AND s.is_simulation = 0 GROUP BY d.rule_name ORDER BY count DESC LIMIT 8"
            )
            .all(),
          decoyInteractions24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM events e JOIN sessions s ON s.id = e.session_id WHERE e.event_type = 'ASSET_VIEW' AND e.asset_id IN (SELECT id FROM assets WHERE workspace_type = 'DECOY') AND e.created_at >= datetime('now', '-1 day') AND s.is_simulation = 0"
            )
            .get().count,
          workspaceTransitions24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM audit_logs a LEFT JOIN sessions s ON s.id = a.session_id WHERE a.action = 'POLICY_MODE_CHANGE' AND a.created_at >= datetime('now', '-1 day') AND COALESCE(s.is_simulation, 0) = 0"
            )
            .get().count,
        }

  const admin =
    role === 'ADMIN'
      ? {
          totalUsers: db
            .prepare(
              "SELECT COUNT(*) AS count FROM users WHERE username NOT LIKE 'decoydesk-simulation-%'"
            )
            .get().count,
          activeUsers: db
            .prepare(
              "SELECT COUNT(*) AS count FROM users WHERE is_active = 1 AND username NOT LIKE 'decoydesk-simulation-%'"
            )
            .get().count,
          enabledRules: db
            .prepare(
              'SELECT COUNT(*) AS count FROM detection_rules WHERE is_enabled = 1'
            )
            .get().count,
          auditEvents24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM audit_logs WHERE created_at >= datetime('now', '-1 day')"
            )
            .get().count,
          inactiveUsers: db
            .prepare(
              "SELECT COUNT(*) AS count FROM users WHERE is_active = 0 AND username NOT LIKE 'decoydesk-simulation-%'"
            )
            .get().count,
          deniedAccess24h: db
            .prepare(
              "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'ACCESS_DENIED' AND created_at >= datetime('now', '-1 day')"
            )
            .get().count,
        }
      : null

  return res.json({
    role,
    scope: role === 'USER' ? 'PERSONAL_SESSION' : 'SECURITY_OPERATIONS',
    session,
    global,
    admin,
    summary: {
      eventCount: db
        .prepare('SELECT COUNT(*) AS count FROM events WHERE session_id = ?')
        .get(session.id).count,
      detectionCount: db
        .prepare(
          'SELECT COUNT(*) AS count FROM detections WHERE session_id = ?'
        )
        .get(session.id).count,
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
