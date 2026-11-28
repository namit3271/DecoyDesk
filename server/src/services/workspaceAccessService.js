const db = require('../db/init')
const { recordEvent } = require('./eventService')
const { getEquivalentAsset } = require('./workspaceService')

function auditAccessDecision({
  sessionId,
  requestedAsset,
  responseAsset,
  session,
  decision,
  reason,
  sourceIp,
}) {
  const allowed = decision === 'ALLOW_NORMAL' || decision === 'ALLOW_DECOY'
  db.prepare(
    'INSERT INTO audit_logs (session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?)'
  ).run(
    sessionId,
    allowed ? 'ASSET_VIEW_POLICY_DECISION' : 'ASSET_VIEW_POLICY_BLOCKED',
    'ASSET',
    requestedAsset.id,
    JSON.stringify({
      decision,
      reason: reason || null,
      requestedAssetId: requestedAsset.id,
      deliveredAssetId: responseAsset?.id || null,
      requestedWorkspaceType: requestedAsset.workspace_type,
      deliveredWorkspaceType: responseAsset?.workspace_type || null,
      riskScore: session?.risk_score ?? null,
      riskLevel: session?.risk_level ?? null,
      mode: session?.mode ?? null,
      sourceIp: sourceIp || null,
    })
  )
}

function recordAssetViewAndResolve({ sessionId, asset, sourceIp }) {
  const pipeline = recordEvent({
    sessionId,
    eventType: 'ASSET_VIEW',
    action: 'VIEW_ASSET',
    assetId: asset.id,
    source: 'workspace',
    riskImpact: 0,
    details: {
      assetName: asset.name,
      sensitivity: asset.sensitivity,
      workspaceType: asset.workspace_type,
    },
  })

  const session = db
    .prepare(
      'SELECT id, risk_score, risk_level, mode, status FROM sessions WHERE id = ?'
    )
    .get(sessionId)

  if (!session || session.status !== 'ACTIVE') {
    auditAccessDecision({
      sessionId,
      requestedAsset: asset,
      responseAsset: null,
      session,
      decision: 'BLOCK_SESSION_NOT_ACTIVE',
      reason: 'SESSION_NOT_ACTIVE_AFTER_DETECTION',
      sourceIp,
    })
    return {
      allowed: false,
      status: 401,
      code: 'SESSION_NOT_ACTIVE',
      message: 'Session is no longer active',
      pipeline,
    }
  }

  const highRisk = ['HIGH', 'CRITICAL'].includes(session.risk_level)
  if (highRisk && session.mode !== 'DECEPTION') {
    auditAccessDecision({
      sessionId,
      requestedAsset: asset,
      responseAsset: null,
      session,
      decision: 'BLOCK_POLICY_MISMATCH',
      reason: 'HIGH_RISK_POLICY_MISMATCH',
      sourceIp,
    })
    return {
      allowed: false,
      status: 403,
      code: 'HIGH_RISK_POLICY_MISMATCH',
      message:
        'Preview blocked because a HIGH or CRITICAL risk session is not in the required DECEPTION mode.',
      pipeline,
    }
  }

  let responseAsset = asset
  let decision = 'ALLOW_NORMAL'

  if (session.mode === 'DECEPTION') {
    responseAsset = getEquivalentAsset(asset.name, asset.type, 'DECOY')
    if (!responseAsset || responseAsset.workspace_type !== 'DECOY') {
      auditAccessDecision({
        sessionId,
        requestedAsset: asset,
        responseAsset: null,
        session,
        decision: 'BLOCK_DECOY_UNAVAILABLE',
        reason: 'DECEPTION_COPY_UNAVAILABLE',
        sourceIp,
      })
      return {
        allowed: false,
        status: 403,
        code: 'DECEPTION_COPY_UNAVAILABLE',
        message:
          'Preview blocked because the active deception policy has no safe decoy copy for this asset.',
        pipeline,
      }
    }
    decision = 'ALLOW_DECOY'
  } else if (asset.workspace_type !== 'NORMAL') {
    auditAccessDecision({
      sessionId,
      requestedAsset: asset,
      responseAsset: null,
      session,
      decision: 'BLOCK_WORKSPACE_MISMATCH',
      reason: 'WORKSPACE_MODE_MISMATCH',
      sourceIp,
    })
    return {
      allowed: false,
      status: 403,
      code: 'WORKSPACE_MODE_MISMATCH',
      message:
        'Preview blocked because the requested asset does not match the active workspace policy.',
      pipeline,
    }
  }

  auditAccessDecision({
    sessionId,
    requestedAsset: asset,
    responseAsset,
    session,
    decision,
    sourceIp,
  })

  return {
    allowed: true,
    status: 200,
    responseAsset,
    session,
    decision,
    pipeline,
  }
}

module.exports = {
  recordAssetViewAndResolve,
}
