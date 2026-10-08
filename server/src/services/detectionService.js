const db = require('../db/init')

function parseConfig(configJson) {
  try {
    return JSON.parse(configJson)
  } catch {
    return {}
  }
}

function evaluateSensitiveBurst(sessionId, rule) {
  const config = parseConfig(rule.config_json)
  const windowSeconds = Number(config.windowSeconds) || 30
  const threshold = Number(config.threshold) || 5
  const sensitivities = config.minimumSensitivity || [
    'MEDIUM',
    'HIGH',
    'CRITICAL',
  ]

  const rows = db
    .prepare(
      "SELECT DISTINCT e.asset_id, e.created_at, a.name, a.sensitivity, a.workspace_type FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_VIEW' AND e.created_at >= datetime('now', ?) AND a.sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY e.created_at DESC"
    )
    .all(sessionId, '-' + windowSeconds + ' seconds')

  if (rows.length < threshold) return null

  const eligible = rows.filter((row) => sensitivities.includes(row.sensitivity))

  if (eligible.length < threshold) return null

  const recent = db
    .prepare(
      "SELECT id FROM detections WHERE session_id = ? AND rule_id = ? AND created_at >= datetime('now', ?) LIMIT 1"
    )
    .get(sessionId, rule.id, '-' + windowSeconds + ' seconds')

  if (recent) return null

  const evidence = {
    threshold,
    windowSeconds,
    observedCount: eligible.length,
    assets: eligible.slice(0, threshold).map((asset) => ({
      id: asset.asset_id,
      name: asset.name,
      sensitivity: asset.sensitivity,
      workspaceType: asset.workspace_type,
      observedAt: asset.created_at,
    })),
  }

  const result = db
    .prepare(
      'INSERT INTO detections (session_id, rule_id, rule_name, evidence_json, risk_impact) VALUES (?, ?, ?, ?, ?)'
    )
    .run(
      sessionId,
      rule.id,
      rule.name,
      JSON.stringify(evidence),
      rule.risk_impact
    )

  return db
    .prepare(
      'SELECT id, session_id, rule_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE id = ?'
    )
    .get(result.lastInsertRowid)
}

function evaluateDecoyInteraction(sessionId, rule) {
  const recentEvent = db
    .prepare(
      "SELECT e.id, e.asset_id, e.created_at, a.name, a.sensitivity, a.workspace_type FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_VIEW' AND a.workspace_type = 'DECOY' ORDER BY e.id DESC LIMIT 1"
    )
    .get(sessionId)

  if (!recentEvent) return null

  const existing = db
    .prepare(
      "SELECT id FROM detections WHERE session_id = ? AND rule_id = ? AND created_at >= datetime('now', '-30 seconds') LIMIT 1"
    )
    .get(sessionId, rule.id)

  if (existing) return null

  const evidence = {
    assetId: recentEvent.asset_id,
    assetName: recentEvent.name,
    sensitivity: recentEvent.sensitivity,
    workspaceType: recentEvent.workspace_type,
    observedAt: recentEvent.created_at,
  }

  const result = db
    .prepare(
      'INSERT INTO detections (session_id, rule_id, rule_name, evidence_json, risk_impact) VALUES (?, ?, ?, ?, ?)'
    )
    .run(
      sessionId,
      rule.id,
      rule.name,
      JSON.stringify(evidence),
      rule.risk_impact
    )

  return db
    .prepare(
      'SELECT id, session_id, rule_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE id = ?'
    )
    .get(result.lastInsertRowid)
}

function evaluateCountEvents(sessionId, rule) {
  const config = parseConfig(rule.config_json)
  const eventType = config.eventType
  const threshold = Number(config.threshold) || 1
  const windowSeconds = Number(config.windowSeconds) || 60
  const workspaceType = config.workspaceType || null
  const action = config.action || config.matchingAction || null
  const sensitivities = Array.isArray(config.sensitivities)
    ? config.sensitivities
    : null

  if (!eventType) return null

  const rows = db
    .prepare(
      "SELECT e.id, e.asset_id, e.created_at, e.action, e.source, a.name, a.sensitivity, a.workspace_type FROM events e LEFT JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = ? AND e.created_at >= datetime('now', ?) ORDER BY e.id DESC"
    )
    .all(sessionId, eventType, '-' + windowSeconds + ' seconds')

  const matching = rows.filter((row) => {
    const matchesWorkspace =
      !workspaceType || row.workspace_type === workspaceType
    const matchesAction = !action || row.action === action
    const matchesSensitivity =
      !sensitivities || sensitivities.includes(row.sensitivity)
    return matchesWorkspace && matchesAction && matchesSensitivity
  })

  if (matching.length < threshold) return null

  // Prevent the same rule from firing repeatedly for the same short-lived pattern.
  const existing = db
    .prepare(
      "SELECT id FROM detections WHERE session_id = ? AND rule_id = ? AND created_at >= datetime('now', ?) LIMIT 1"
    )
    .get(sessionId, rule.id, '-' + windowSeconds + ' seconds')

  if (existing) return null

  const evidence = {
    threshold,
    windowSeconds,
    observedCount: matching.length,
    eventType,
    action,
    workspaceType,
    events: matching.slice(0, threshold).map((event) => ({
      eventId: event.id,
      assetId: event.asset_id,
      assetName: event.name,
      action: event.action,
      source: event.source,
      sensitivity: event.sensitivity,
      workspaceType: event.workspace_type,
      observedAt: event.created_at,
    })),
  }

  const result = db
    .prepare(
      'INSERT INTO detections (session_id, rule_id, rule_name, evidence_json, risk_impact) VALUES (?, ?, ?, ?, ?)'
    )
    .run(
      sessionId,
      rule.id,
      rule.name,
      JSON.stringify(evidence),
      rule.risk_impact
    )

  return db
    .prepare(
      'SELECT id, session_id, rule_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE id = ?'
    )
    .get(result.lastInsertRowid)
}

function evaluateSession(sessionId) {
  const rules = db
    .prepare(
      'SELECT id, name, description, config_json, risk_impact FROM detection_rules WHERE is_enabled = 1 ORDER BY id'
    )
    .all()

  const detections = []

  for (const rule of rules) {
    let detection = null
    const config = parseConfig(rule.config_json)

    if (rule.name === 'SENSITIVE_ASSET_BURST') {
      detection = evaluateSensitiveBurst(sessionId, rule)
    } else if (rule.name === 'DECOY_ASSET_INTERACTION') {
      detection = evaluateDecoyInteraction(sessionId, rule)
    } else if (config.mode === 'COUNT_EVENTS') {
      detection = evaluateCountEvents(sessionId, rule)
    }

    if (detection) detections.push(detection)
  }

  return detections
}

function getSessionDetections(sessionId, limit = 100) {
  return db
    .prepare(
      'SELECT id, session_id, rule_id, rule_name, evidence_json, risk_impact, created_at FROM detections WHERE session_id = ? ORDER BY id DESC LIMIT ?'
    )
    .all(sessionId, Math.min(Math.max(limit, 1), 500))
}

module.exports = {
  evaluateSession,
  getSessionDetections,
}
