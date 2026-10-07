const db = require('../db/init')

function parseJson(value) {
  try {
    return JSON.parse(value || '{}')
  } catch {
    return {}
  }
}

function getIncidentReport(sessionId) {
  const session = db.prepare(
    'SELECT id, user_id, role, risk_score, risk_level, mode, status, started_at, ended_at, last_activity_at FROM sessions WHERE id = ?'
  ).get(sessionId)

  if (!session) return null

  const events = db.prepare(
    'SELECT id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE session_id = ? ORDER BY id'
  ).all(sessionId).map((event) => ({
    ...event,
    details: parseJson(event.details_json),
  }))

  const detections = db.prepare(
    'SELECT id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE session_id = ? ORDER BY id'
  ).all(sessionId).map((detection) => ({
    ...detection,
    evidence: parseJson(detection.evidence_json),
  }))

  const alerts = db.prepare(
    'SELECT id, severity, title, message, status, created_at, acknowledged_at FROM alerts WHERE session_id = ? ORDER BY id'
  ).all(sessionId)

  const riskTimeline = db.prepare(
    'SELECT id, stage, risk_score, risk_level, reasons_json, created_at FROM risk_assessments WHERE session_id = ? ORDER BY id'
  ).all(sessionId).map((entry) => ({
    ...entry,
    reasons: parseJson(entry.reasons_json),
  }))

  const auditLogs = db.prepare(
    'SELECT id, action, target_type, target_id, details_json, created_at FROM audit_logs WHERE session_id = ? ORDER BY id'
  ).all(sessionId).map((entry) => ({
    ...entry,
    details: parseJson(entry.details_json),
  }))

  return {
    generatedAt: new Date().toISOString(),
    session,
    summary: {
      eventCount: events.length,
      detectionCount: detections.length,
      alertCount: alerts.length,
      highestRiskScore: Math.max(
        session.risk_score,
        ...riskTimeline.map((item) => item.risk_score)
      ),
    },
    events,
    detections,
    alerts,
    riskTimeline,
    auditLogs,
  }
}

module.exports = {
  getIncidentReport,
}
