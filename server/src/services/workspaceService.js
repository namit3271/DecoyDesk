const db = require('../db/init')

function getSession(sessionId) {
  return db
    .prepare(
      "SELECT id, role, risk_score, risk_level, mode, status FROM sessions WHERE id = ? AND status = 'ACTIVE'"
    )
    .get(sessionId)
}

function getWorkspaceType(session) {
  return session.mode === 'DECEPTION' ? 'DECOY' : 'NORMAL'
}

function getWorkspace(sessionId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)
  const assets = db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE workspace_type = ? AND is_active = 1 ORDER BY name'
    )
    .all(workspaceType)
    .map((asset) => ({
      ...asset,
      folder: getAssetFolder(asset),
    }))

  return {
    workspaceType,
    session: {
      id: session.id,
      riskScore: session.risk_score,
      riskLevel: session.risk_level,
      mode: session.mode,
    },
    banner:
      session.mode === 'DECEPTION'
        ? 'Controlled deception mode is active for this session.'
        : session.mode === 'MONITORED'
          ? 'Enhanced monitoring is active for this session.'
          : 'Standard synthetic workspace is active.',
    safety:
      'All files and content in this workspace are synthetic application data. No real operating-system files are modified.',
    assets,
  }
}

function getAssetForSession(sessionId, assetId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)

  return db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE id = ? AND workspace_type = ? AND is_active = 1'
    )
    .get(assetId, workspaceType)
}

function getAssetFolder(asset) {
  const name = asset.name.toLowerCase()

  if (name.includes('payroll') || name.includes('financial')) return 'Finance'
  if (name.includes('employee')) return 'People'
  if (name.includes('project')) return 'Projects'
  if (name.includes('credential') || name.includes('backup')) return 'Security'
  return 'General'
}

function searchWorkspaceAssets(sessionId, query = '') {
  const session = getSession(sessionId)
  if (!session) return null

  const workspaceType = getWorkspaceType(session)
  const assets = db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE workspace_type = ? AND is_active = 1 ORDER BY name'
    )
    .all(workspaceType)

  const normalized = query.trim().toLowerCase()
  const results = normalized
    ? assets.filter((asset) =>
        [asset.name, asset.type, asset.sensitivity, getAssetFolder(asset)]
          .join(' ')
          .toLowerCase()
          .includes(normalized)
      )
    : assets

  return results.map((asset) => ({
    ...asset,
    folder: getAssetFolder(asset),
  }))
}

function getAssetPreview(asset) {
  const isDecoy = asset.workspace_type === 'DECOY'
  const banner = isDecoy
    ? 'DECOY RESOURCE — SYNTHETIC TRAP CONTENT'
    : 'NORMAL RESOURCE — SYNTHETIC TRAINING CONTENT'

  if (asset.type === 'SPREADSHEET') {
    return {
      format: 'SPREADSHEET',
      banner,
      columns: ['Employee ID', 'Department', 'Monthly Amount', 'Status'],
      rows: isDecoy
        ? [
            ['D-104', 'Finance', '₹12,84,000', 'TRAP'],
            ['D-205', 'Operations', '₹9,40,000', 'MONITORED'],
            ['D-311', 'Engineering', '₹15,25,000', 'TRAP'],
            ['D-412', 'HR', '₹7,80,000', 'SYNTHETIC'],
          ]
        : [
            ['N-104', 'Finance', '₹82,000', 'Verified'],
            ['N-205', 'Operations', '₹71,500', 'Verified'],
            ['N-311', 'Engineering', '₹96,200', 'Verified'],
            ['N-412', 'HR', '₹62,400', 'Verified'],
          ],
    }
  }

  if (asset.type === 'PDF') {
    return {
      format: 'DOCUMENT',
      banner,
      title: isDecoy
        ? 'Confidential Investigation Brief (Simulated)'
        : asset.name.replace('.pdf', ''),
      paragraphs: isDecoy
        ? [
            'This document is intentionally synthetic and exists to observe suspicious access patterns.',
            'The displayed figures are fabricated training values and contain no real personal or financial information.',
            'Interaction with this document contributes to the controlled deception demonstration.',
          ]
        : [
            'This document is part of the DecoyDesk synthetic training workspace.',
            'All names, values and references shown in this viewer are fabricated.',
            'The resource is provided to demonstrate access monitoring and session-level risk analysis.',
          ],
    }
  }

  if (asset.type === 'TEXT') {
    return {
      format: 'TEXT',
      banner,
      content: isDecoy
        ? 'username=finance_demo\npassword=DECOY_ONLY\nendpoint=synthetic://trap\nstatus=MONITORED'
        : 'username=training_user\npassword=synthetic_placeholder\nendpoint=synthetic://normal\nstatus=TRAINING',
    }
  }

  return {
    format: 'ARCHIVE',
    banner,
    entries: isDecoy
      ? ['trap-finance.txt', 'decoy-payroll.xlsx', 'monitoring-notes.pdf']
      : ['project-notes.pdf', 'employee-list.xlsx', 'training-readme.txt'],
  }
}

module.exports = {
  getWorkspace,
  getAssetForSession,
  getAssetPreview,
  searchWorkspaceAssets,
  getAssetFolder,
}
