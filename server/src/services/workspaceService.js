const db = require('../db/init')

function getSession(sessionId) {
  return db.prepare(
    'SELECT id, role, risk_score, risk_level, mode, status FROM sessions WHERE id = ? AND status = \'ACTIVE\''
  ).get(sessionId)
}

function getWorkspaceType(session) {
  return session.mode === 'DECEPTION' ? 'DECOY' : 'NORMAL'
}

function getWorkspace(sessionId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)
  const assets = db.prepare(
    'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE workspace_type = ? AND is_active = 1 ORDER BY name'
  ).all(workspaceType)

  return {
    workspaceType,
    session: {
      id: session.id,
      riskScore: session.risk_score,
      riskLevel: session.risk_level,
      mode: session.mode,
    },
    assets,
  }
}

function getAssetForSession(sessionId, assetId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)

  return db.prepare(
    'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE id = ? AND workspace_type = ? AND is_active = 1'
  ).get(assetId, workspaceType)
}

module.exports = {
  getWorkspace,
  getAssetForSession,
}
