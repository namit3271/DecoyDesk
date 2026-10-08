const db = require('../db/init')

function getReplayTimeline(sessionId) {
  const events = db
    .prepare(
      'SELECT id, created_at, event_type, action, asset_id, source, details_json FROM events WHERE session_id = ?'
    )
    .all(sessionId)
    .map((item) => ({
      replayId: 'event-' + item.id,
      kind: 'EVENT',
      timestamp: item.created_at,
      title: item.action,
      type: item.event_type,
      assetId: item.asset_id,
      source: item.source,
      details: JSON.parse(item.details_json || '{}'),
    }))

  const detections = db
    .prepare(
      'SELECT id, created_at, rule_name, evidence_json, risk_impact FROM detections WHERE session_id = ?'
    )
    .all(sessionId)
    .map((item) => ({
      replayId: 'detection-' + item.id,
      kind: 'DETECTION',
      timestamp: item.created_at,
      title: item.rule_name,
      details: JSON.parse(item.evidence_json || '{}'),
      riskImpact: item.risk_impact,
    }))

  const riskChanges = db
    .prepare(
      "SELECT id, created_at, action, details_json FROM audit_logs WHERE session_id = ? AND action IN ('RISK_UPDATED', 'POLICY_MODE_CHANGE')"
    )
    .all(sessionId)
    .map((item) => ({
      replayId: 'audit-' + item.id,
      kind: item.action,
      timestamp: item.created_at,
      title: item.action,
      details: JSON.parse(item.details_json || '{}'),
    }))

  return [...events, ...detections, ...riskChanges].sort(
    (a, b) =>
      a.timestamp.localeCompare(b.timestamp) ||
      a.replayId.localeCompare(b.replayId)
  )
}

module.exports = {
  getReplayTimeline,
}
