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
  // Detection runs after every event. Only the current event may trigger this
  // rule; an old decoy view must not be reused for an unrelated later action.
  const recentEvent = db
    .prepare(
      "SELECT e.id, e.asset_id, e.created_at, a.name, a.sensitivity, a.workspace_type FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_VIEW' AND a.workspace_type = 'DECOY' AND e.id = (SELECT id FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 1) LIMIT 1"
    )
    .get(sessionId, sessionId)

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
  const distinctAssets = config.distinctAssets === true

  if (!eventType) return null

  const rows = db
    .prepare(
      "SELECT e.id, e.asset_id, e.created_at, e.action, e.source, a.name, a.sensitivity, a.workspace_type FROM events e LEFT JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = ? AND e.created_at >= datetime('now', ?) ORDER BY e.id DESC"
    )
    .all(sessionId, eventType, '-' + windowSeconds + ' seconds')

  const filteredRows = rows.filter((row) => {
    const matchesWorkspace =
      !workspaceType || row.workspace_type === workspaceType
    const matchesAction = !action || row.action === action
    const matchesSensitivity =
      !sensitivities || sensitivities.includes(row.sensitivity)
    return matchesWorkspace && matchesAction && matchesSensitivity
  })
  const matching = distinctAssets
    ? filteredRows.filter(
        (row, index, allRows) =>
          allRows.findIndex(
            (candidate) =>
              (candidate.name || candidate.asset_id || candidate.id) ===
              (row.name || row.asset_id || row.id)
          ) === index
      )
    : filteredRows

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

function evaluateViewThenDownload(sessionId, rule) {
  const config = parseConfig(rule.config_json)
  const windowSeconds = Number(config.windowSeconds) || 120
  const latestEvent = db
    .prepare(
      'SELECT id, event_type, asset_id FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(sessionId)

  // Only evaluate immediately when the current action is a download.
  if (
    !latestEvent ||
    latestEvent.event_type !== 'ASSET_DOWNLOAD' ||
    !latestEvent.asset_id
  ) {
    return null
  }

  // Match by filename so the paired normal/decoy copies count as the same
  // logical document even though their backing asset IDs are different.
  const pair = db
    .prepare(
      "SELECT v.id AS view_event_id, v.asset_id AS viewed_asset_id, v.created_at AS viewed_at, va.name AS asset_name, va.sensitivity AS viewed_sensitivity, va.workspace_type AS viewed_workspace_type, d.id AS download_event_id, d.asset_id AS downloaded_asset_id, d.created_at AS downloaded_at, da.sensitivity AS downloaded_sensitivity, da.workspace_type AS downloaded_workspace_type FROM events d JOIN assets da ON da.id = d.asset_id JOIN events v ON v.session_id = d.session_id AND v.event_type = 'ASSET_VIEW' AND v.id < d.id JOIN assets va ON va.id = v.asset_id AND va.name = da.name WHERE d.id = ? AND d.session_id = ? AND v.created_at >= datetime('now', ?) ORDER BY v.id DESC LIMIT 1"
    )
    .get(latestEvent.id, sessionId, '-' + windowSeconds + ' seconds')

  if (!pair) return null

  const existing = db
    .prepare(
      "SELECT id FROM detections WHERE session_id = ? AND rule_id = ? AND created_at >= datetime('now', ?) LIMIT 1"
    )
    .get(sessionId, rule.id, '-' + windowSeconds + ' seconds')

  if (existing) return null

  const evidence = {
    windowSeconds,
    assetName: pair.asset_name,
    view: {
      eventId: pair.view_event_id,
      assetId: pair.viewed_asset_id,
      sensitivity: pair.viewed_sensitivity,
      workspaceType: pair.viewed_workspace_type,
      observedAt: pair.viewed_at,
    },
    download: {
      eventId: pair.download_event_id,
      assetId: pair.downloaded_asset_id,
      sensitivity: pair.downloaded_sensitivity,
      workspaceType: pair.downloaded_workspace_type,
      observedAt: pair.downloaded_at,
    },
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

function evaluateExfiltrationPattern(sessionId, rule) {
  const config = parseConfig(rule.config_json)
  const windowSeconds = Number(config.windowSeconds) || 120
  const minDistinctDownloads = Number(config.minDistinctDownloads) || 2
  const minDistinctViews = Number(config.minDistinctViews) || 2
  const latestEvent = db
    .prepare(
      'SELECT id, event_type FROM events WHERE session_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(sessionId)

  if (!latestEvent || latestEvent.event_type !== 'ASSET_DOWNLOAD') return null

  const downloads = db
    .prepare(
      "SELECT d.id, d.asset_id, d.created_at, a.name, a.sensitivity, a.workspace_type FROM events d JOIN assets a ON a.id = d.asset_id WHERE d.session_id = ? AND d.event_type = 'ASSET_DOWNLOAD' AND d.created_at >= datetime('now', ?) AND a.sensitivity IN ('HIGH', 'CRITICAL') ORDER BY d.id DESC"
    )
    .all(sessionId, '-' + windowSeconds + ' seconds')

  // Correlate same logical filename across paired NORMAL/DECOY asset IDs.
  const matchingByName = new Map()
  for (const download of downloads) {
    if (matchingByName.has(download.name)) continue

    const view = db
      .prepare(
        "SELECT v.id, v.asset_id, v.created_at, va.sensitivity, va.workspace_type FROM events v JOIN assets va ON va.id = v.asset_id WHERE v.session_id = ? AND v.event_type = 'ASSET_VIEW' AND v.id < ? AND va.name = ? AND v.created_at >= datetime('now', ?) ORDER BY v.id DESC LIMIT 1"
      )
      .get(
        sessionId,
        download.id,
        download.name,
        '-' + windowSeconds + ' seconds'
      )

    if (view) {
      matchingByName.set(download.name, {
        assetName: download.name,
        download: {
          eventId: download.id,
          assetId: download.asset_id,
          sensitivity: download.sensitivity,
          workspaceType: download.workspace_type,
          observedAt: download.created_at,
        },
        view: {
          eventId: view.id,
          assetId: view.asset_id,
          sensitivity: view.sensitivity,
          workspaceType: view.workspace_type,
          observedAt: view.created_at,
        },
      })
    }
  }

  const correlatedAssets = Array.from(matchingByName.values())
  if (
    correlatedAssets.length < minDistinctDownloads ||
    correlatedAssets.length < minDistinctViews
  ) {
    return null
  }

  const existing = db
    .prepare(
      "SELECT id FROM detections WHERE session_id = ? AND rule_id = ? AND created_at >= datetime('now', ?) LIMIT 1"
    )
    .get(sessionId, rule.id, '-' + windowSeconds + ' seconds')
  if (existing) return null

  const evidence = {
    windowSeconds,
    distinctViewedAndDownloadedFiles: correlatedAssets.length,
    assets: correlatedAssets,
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
    } else if (config.mode === 'VIEW_THEN_DOWNLOAD') {
      detection = evaluateViewThenDownload(sessionId, rule)
    } else if (config.mode === 'EXFILTRATION_PATTERN') {
      detection = evaluateExfiltrationPattern(sessionId, rule)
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
