const db = require('../db/init')

const EVENT_TYPES = [
  'ASSET_VIEW',
  'ASSET_DOWNLOAD',
  'ASSET_SEARCH',
  'WORKSPACE_OPEN',
  'USER_ACTION',
]

function recordEvent({
  sessionId,
  eventType,
  action,
  assetId = null,
  source = 'workspace',
  riskImpact = 0,
  details = {},
}) {
  if (!EVENT_TYPES.includes(eventType)) {
    throw new Error('Unsupported event type')
  }

  const insert = db.prepare(
    'INSERT INTO events (session_id, event_type, action, asset_id, source, risk_impact, details_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )

  const result = insert.run(
    sessionId,
    eventType,
    action,
    assetId,
    source,
    riskImpact,
    JSON.stringify(details)
  )

  // One event can trigger the full defensive loop: detection -> risk -> policy -> alert.
  const { evaluateSession } = require('./detectionService')
  const detections = evaluateSession(sessionId)
  const { applyDetectionRisk } = require('./riskService')
  const riskUpdates = detections.map((detection) =>
    applyDetectionRisk(sessionId, detection)
  )

  const { applyPolicy } = require('./policyService')
  const policyChanges = detections.length ? [applyPolicy(sessionId)] : []

  const { createDetectionAlert } = require('./alertService')
  const alerts = detections.map((detection, index) =>
    createDetectionAlert(sessionId, detection, riskUpdates[index])
  )

  db.prepare(
    "UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
  ).run(sessionId)

  const event = db
    .prepare(
      'SELECT id, session_id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE id = ?'
    )
    .get(result.lastInsertRowid)

  return {
    event,
    detections,
    riskUpdates,
    policyChanges,
    alerts,
  }
}

function getSessionEvents(sessionId, limit = 100) {
  return db
    .prepare(
      'SELECT id, session_id, event_type, action, asset_id, source, risk_impact, details_json, created_at FROM events WHERE session_id = ? ORDER BY id DESC LIMIT ?'
    )
    .all(sessionId, Math.min(Math.max(limit, 1), 500))
}

module.exports = {
  recordEvent,
  getSessionEvents,
  EVENT_TYPES,
}
