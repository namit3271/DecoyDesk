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

  const titleByRule = {
    SUCCESSFUL_LOGIN_AFTER_IP_SPRAY:
      'Successful login after suspicious IP activity',
    DECOY_ASSET_INTERACTION: 'Decoy asset interaction detected',
    DECOY_DOWNLOAD: 'Decoy file download detected',
    SENSITIVE_ASSET_DOWNLOAD: 'Sensitive file download detected',
    DOWNLOAD_BURST: 'Rapid file downloads detected',
    VIEW_THEN_DOWNLOAD: 'File view followed by download',
    EXFILTRATION_PATTERN: 'Correlated data-exfiltration pattern detected',
    SENSITIVE_ASSET_BURST: 'Sensitive file access burst detected',
    DECOY_PORTAL_INTERACTION: 'Deception portal interaction detected',
  }
  const title =
    titleByRule[detection.rule_name] ||
    'Suspicious asset access pattern detected'

  const firstAsset = evidence.events?.[0] || evidence.assets?.[0]
  let message

  switch (detection.rule_name) {
    case 'SUCCESSFUL_LOGIN_AFTER_IP_SPRAY':
      message = `A successful login to ${evidence.successfulUsername || 'an account'} followed ${evidence.failedAttempts || 0} failed login attempts across ${evidence.distinctUsernames || 0} usernames from source IP ${evidence.sourceIp || 'unknown'} within ${evidence.windowMinutes || 15} minutes.`
      break
    case 'DECOY_ASSET_INTERACTION':
      message = `A deception asset was accessed: ${evidence.assetName || detection.rule_name}.`
      break
    case 'DECOY_DOWNLOAD':
      message = `A file was downloaded from the deception workspace: ${firstAsset?.assetName || firstAsset?.name || 'synthetic asset'}.`
      break
    case 'SENSITIVE_ASSET_DOWNLOAD':
      message = `A ${firstAsset?.sensitivity || 'high-sensitivity'} file was downloaded: ${firstAsset?.assetName || firstAsset?.name || 'synthetic asset'}.`
      break
    case 'DOWNLOAD_BURST':
      message = `The session downloaded ${evidence.observedCount || 0} distinct files within ${evidence.windowSeconds || 60} seconds.`
      break
    case 'VIEW_THEN_DOWNLOAD':
      message = `The session viewed and then downloaded ${evidence.assetName || 'the same file'} within ${evidence.windowSeconds || 120} seconds.`
      break
    case 'EXFILTRATION_PATTERN':
      message = `The session viewed and downloaded ${evidence.distinctViewedAndDownloadedFiles || 0} distinct high-sensitivity files within ${evidence.windowSeconds || 120} seconds.`
      break
    case 'SENSITIVE_ASSET_BURST':
      message = `${evidence.observedCount || 0} sensitive assets were viewed within ${evidence.windowSeconds || 30} seconds.`
      break
    case 'DECOY_PORTAL_INTERACTION':
      message =
        'A synthetic deception portal interaction was recorded; submitted values are not retained.'
      break
    default:
      message = `${evidence.observedCount || 0} matching events were observed within ${evidence.windowSeconds || 60} seconds.`
  }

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

function getLatestAlertReview(alertId) {
  const row = db
    .prepare(
      "SELECT a.user_id, a.details_json, a.created_at, u.username AS reviewer FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE a.action = 'ALERT_REVIEWED' AND a.target_type = 'ALERT' AND a.target_id = ? ORDER BY a.id DESC LIMIT 1"
    )
    .get(String(alertId))

  if (!row) return null

  let details = {}
  try {
    details = JSON.parse(row.details_json || '{}')
  } catch {
    details = {}
  }

  return {
    outcome: details.outcome || null,
    note: details.note || '',
    reviewerId: row.user_id,
    reviewer: row.reviewer || 'Unknown reviewer',
    reviewedAt: row.created_at,
  }
}

function getSystemAlert(alertId) {
  const alert = db
    .prepare(
      "SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.is_simulation FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id WHERE a.id = ?"
    )
    .get(alertId)

  if (!alert) return null
  return { ...alert, review: getLatestAlertReview(alertId) }
}

function getSystemAlerts(limit = 100, status = null) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500)
  const alerts = status
    ? db
        .prepare(
          "SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.is_simulation FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id WHERE a.status = ? ORDER BY a.id DESC LIMIT ?"
        )
        .all(status, safeLimit)
    : db
        .prepare(
          "SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.is_simulation FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id ORDER BY a.id DESC LIMIT ?"
        )
        .all(safeLimit)

  return alerts.map((alert) => ({
    ...alert,
    review: getLatestAlertReview(alert.id),
  }))
}

function reviewSystemAlert(
  alertId,
  reviewerUserId,
  reviewerSessionId,
  outcome,
  note
) {
  const updateReview = db.transaction(() => {
    const alert = db
      .prepare('SELECT id, session_id, status FROM alerts WHERE id = ?')
      .get(alertId)

    if (!alert) return 'NOT_FOUND'
    if (alert.status === 'CLOSED') return 'ALREADY_CLOSED'
    if (!['OPEN', 'ACKNOWLEDGED'].includes(alert.status)) {
      return 'INVALID_STATUS'
    }

    const nextStatus = outcome === 'NEEDS_FOLLOW_UP' ? 'ACKNOWLEDGED' : 'CLOSED'
    const update = db
      .prepare(
        "UPDATE alerts SET status = ?, acknowledged_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('OPEN', 'ACKNOWLEDGED')"
      )
      .run(nextStatus, alertId)

    if (update.changes !== 1) return 'ALREADY_CLOSED'

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      reviewerUserId,
      reviewerSessionId,
      'ALERT_REVIEWED',
      'ALERT',
      String(alertId),
      JSON.stringify({
        outcome,
        note,
        previousStatus: alert.status,
        newStatus: nextStatus,
        alertSessionId: alert.session_id,
      })
    )

    return null
  })

  const error = updateReview()
  if (error) return { error }

  return { alert: getSystemAlert(alertId) }
}

module.exports = {
  createDetectionAlert,
  getSessionAlerts,
  getSystemAlerts,
  acknowledgeAlert,
  acknowledgeSystemAlert,
  reviewSystemAlert,
}
