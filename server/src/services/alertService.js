const db = require('../db/init')
const logger = require('../logger')

function severityFromRiskLevel(level) {
  if (level === 'CRITICAL') return 'CRITICAL'
  if (level === 'HIGH') return 'HIGH'
  if (level === 'MEDIUM') return 'MEDIUM'
  return 'LOW'
}

function createDetectionAlert(sessionId, detection, riskUpdate) {
  const severity = severityFromRiskLevel(riskUpdate?.level || 'MEDIUM')
  const evidence = JSON.parse(detection.evidence_json || '{}')

  const title =
    detection.rule_name === 'DECOY_ASSET_INTERACTION'
      ? 'Decoy asset interaction detected'
      : 'Suspicious asset access pattern detected'

  const message =
    detection.rule_name === 'DECOY_ASSET_INTERACTION'
      ? `A deception asset was accessed: ${evidence.assetName || detection.rule_name}`
      : `${evidence.observedCount || 0} sensitive assets were accessed within ${evidence.windowSeconds || 30} seconds.`

  const result = db
    .prepare(
      'INSERT INTO alerts (session_id, detection_id, severity, title, message) VALUES (?, ?, ?, ?, ?)'
    )
    .run(sessionId, detection.id, severity, title, message)

  const alert = db
    .prepare(
      'SELECT id, session_id, detection_id, severity, title, message, status, created_at FROM alerts WHERE id = ?'
    )
    .get(result.lastInsertRowid)

  logger.warn('Security alert created', {
    alertId: alert.id,
    sessionId,
    detectionId: detection.id,
    severity,
    title,
  })

  return alert
}

function getSessionAlerts(sessionId, limit = 100) {
  return db
    .prepare(
      'SELECT id, session_id, detection_id, severity, title, message, status, created_at, acknowledged_at FROM alerts WHERE session_id = ? ORDER BY id DESC LIMIT ?'
    )
    .all(sessionId, Math.min(Math.max(limit, 1), 500))
}

function acknowledgeAlert(sessionId, alertId) {
  const result = db
    .prepare(
      "UPDATE alerts SET status = 'ACKNOWLEDGED', acknowledged_at = CURRENT_TIMESTAMP WHERE id = ? AND session_id = ? AND status = 'OPEN'"
    )
    .run(alertId, sessionId)

  if (result.changes === 0) return null

  return db
    .prepare(
      'SELECT id, session_id, detection_id, severity, title, message, status, created_at, acknowledged_at FROM alerts WHERE id = ?'
    )
    .get(alertId)
}

function acknowledgeSystemAlert(alertId) {
  const result = db
    .prepare(
      "UPDATE alerts SET status = 'ACKNOWLEDGED', acknowledged_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'OPEN'"
    )
    .run(alertId)

  if (result.changes === 0) return null

  return db
    .prepare(
      'SELECT id, session_id, detection_id, severity, title, message, status, created_at, acknowledged_at FROM alerts WHERE id = ?'
    )
    .get(alertId)
}

function getSystemAlerts(limit = 100, status = null) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500)

  if (status) {
    return db
      .prepare(
        'SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, u.username FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id WHERE a.status = ? ORDER BY a.id DESC LIMIT ?'
      )
      .all(status, safeLimit)
  }

  return db
    .prepare(
      'SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, u.username FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id ORDER BY a.id DESC LIMIT ?'
    )
    .all(safeLimit)
}

module.exports = {
  createDetectionAlert,
  getSessionAlerts,
  getSystemAlerts,
  acknowledgeAlert,
  acknowledgeSystemAlert,
}
