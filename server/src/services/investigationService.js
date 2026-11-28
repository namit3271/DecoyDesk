const db = require('../db/init')

function getInvestigation(sessionId, filters = {}) {
  const search = (filters.search || '').trim().toLowerCase()
  const eventType = filters.eventType || ''
  const severity = filters.severity || ''

  const session = db
    .prepare(
      'SELECT s.id, s.user_id, u.username, s.role, s.risk_score, s.risk_level, s.mode, s.status, s.started_at, s.ended_at, s.last_activity_at, s.is_simulation FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
    )
    .get(sessionId)

  let events = db
    .prepare(
      'SELECT id, session_id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 500'
    )
    .all(sessionId)

  if (eventType) {
    events = events.filter((event) => event.event_type === eventType)
  }

  if (search) {
    events = events.filter((event) => {
      const haystack = JSON.stringify(event).toLowerCase()
      return haystack.includes(search)
    })
  }

  let detections = db
    .prepare(
      'SELECT id, session_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE session_id = ? ORDER BY id DESC LIMIT 500'
    )
    .all(sessionId)

  if (search) {
    detections = detections.filter((detection) =>
      JSON.stringify(detection).toLowerCase().includes(search)
    )
  }

  let alerts = db
    .prepare(
      'SELECT id, session_id, detection_id, severity, title, message, status, created_at, acknowledged_at FROM alerts WHERE session_id = ? ORDER BY id DESC LIMIT 500'
    )
    .all(sessionId)

  if (severity) {
    alerts = alerts.filter((alert) => alert.severity === severity)
  }

  if (search) {
    alerts = alerts.filter((alert) =>
      JSON.stringify(alert).toLowerCase().includes(search)
    )
  }

  const riskTimeline = db
    .prepare(
      'SELECT id, stage, risk_score, risk_level, reasons_json, created_at FROM risk_assessments WHERE session_id = ? ORDER BY id DESC LIMIT 100'
    )
    .all(sessionId)

  const auditLogs = db
    .prepare(
      'SELECT id, action, target_type, target_id, details_json, created_at FROM audit_logs WHERE session_id = ? ORDER BY id DESC LIMIT 100'
    )
    .all(sessionId)

  return {
    session,
    filters: {
      search,
      eventType,
      severity,
    },
    counts: {
      events: events.length,
      detections: detections.length,
      alerts: alerts.length,
      auditLogs: auditLogs.length,
    },
    events,
    detections,
    alerts,
    riskTimeline,
    auditLogs,
  }
}

module.exports = {
  getInvestigation,
}
