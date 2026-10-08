const express = require('express')
const authenticateToken = require('../middleware/auth')
const {
  getWorkspace,
  getAssetForSession,
  getAssetPreview,
  searchWorkspaceAssets,
} = require('../services/workspaceService')
const { recordEvent } = require('../services/eventService')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  const workspace = getWorkspace(req.auth.sessionId)

  if (!workspace) {
    return res.status(401).json({ message: 'Active session not found' })
  }

  return res.json(workspace)
})

router.post('/open', authenticateToken, (req, res) => {
  const workspace = getWorkspace(req.auth.sessionId)

  if (!workspace) {
    return res.status(401).json({ message: 'Active session not found' })
  }

  const db = require('../db/init')
  const existingOpen = db
    .prepare(
      "SELECT id, session_id, event_type, action, source, details_json, created_at FROM events WHERE session_id = ? AND event_type = 'WORKSPACE_OPEN' ORDER BY id ASC LIMIT 1"
    )
    .get(req.auth.sessionId)

  if (existingOpen) {
    return res.json({
      alreadyOpened: true,
      workspace,
      event: existingOpen,
    })
  }

  const pipeline = recordEvent({
    sessionId: req.auth.sessionId,
    eventType: 'WORKSPACE_OPEN',
    action: 'OPEN_WORKSPACE',
    source: 'workspace',
    riskImpact: 0,
    details: {
      workspaceType: workspace.workspaceType,
      mode: workspace.session.mode,
    },
  })

  return res.status(201).json({
    alreadyOpened: false,
    workspace: getWorkspace(req.auth.sessionId),
    event: pipeline.event,
    pipeline,
  })
})

router.post('/search', authenticateToken, (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : ''

  if (query.length > 100) {
    return res
      .status(400)
      .json({ message: 'Search query must be 100 characters or fewer' })
  }

  const results = searchWorkspaceAssets(req.auth.sessionId, query)

  if (!results) {
    return res.status(401).json({ message: 'Active session not found' })
  }

  recordEvent({
    sessionId: req.auth.sessionId,
    eventType: 'ASSET_SEARCH',
    action: 'SEARCH_ASSETS',
    source: 'workspace-search',
    riskImpact: 0,
    details: {
      query,
      resultCount: results.length,
    },
  })

  return res.json({
    query,
    resultCount: results.length,
    assets: results,
  })
})

router.get('/assets/:assetId', authenticateToken, (req, res) => {
  const asset = getAssetForSession(req.auth.sessionId, req.params.assetId)

  if (!asset) {
    return res.status(404).json({
      message: 'Asset is not available in the current workspace',
    })
  }

  return res.json({
    asset,
    preview: getAssetPreview(asset),
  })
})

router.post('/assets/:assetId/download', authenticateToken, (req, res) => {
  const asset = getAssetForSession(req.auth.sessionId, req.params.assetId)

  if (!asset) {
    return res.status(404).json({
      message: 'Asset is not available in the current workspace',
    })
  }

  const pipeline = recordEvent({
    sessionId: req.auth.sessionId,
    eventType: 'ASSET_DOWNLOAD',
    action: 'DOWNLOAD_ASSET',
    assetId: asset.id,
    source: 'workspace',
    riskImpact: 0,
    details: {
      assetName: asset.name,
      sensitivity: asset.sensitivity,
      workspaceType: asset.workspace_type,
      synthetic: true,
    },
  })

  return res.status(201).json({
    asset,
    preview: getAssetPreview(asset),
    event: pipeline.event,
    pipeline,
    download: {
      synthetic: true,
      note: 'This download contains synthetic demonstration data only.',
    },
  })
})

router.post('/decoy-portal/interact', authenticateToken, (req, res) => {
  const session = getWorkspace(req.auth.sessionId)

  if (!session || session.workspaceType !== 'DECOY') {
    return res.status(409).json({
      message: 'Decoy portal is available only in DECEPTION mode',
    })
  }

  const pipeline = recordEvent({
    sessionId: req.auth.sessionId,
    eventType: 'USER_ACTION',
    action: 'DECOY_PORTAL_INTERACTION',
    source: 'decoy-portal',
    riskImpact: 0,
    details: {
      outcome: 'SIMULATION_ONLY',
      credentialCapture: false,
    },
  })

  return res.status(201).json({
    event: pipeline.event,
    pipeline,
  })
})

router.post('/assets/:assetId/open', authenticateToken, (req, res) => {
  const asset = getAssetForSession(req.auth.sessionId, req.params.assetId)

  if (!asset) {
    return res.status(404).json({
      message: 'Asset is not available in the current workspace',
    })
  }

  const pipeline = recordEvent({
    sessionId: req.auth.sessionId,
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

  return res.status(201).json({
    asset,
    preview: getAssetPreview(asset),
    event: pipeline.event,
    pipeline,
  })
})

module.exports = router
