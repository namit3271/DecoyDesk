const express = require('express')
const rateLimit = require('express-rate-limit')
const authenticateToken = require('../middleware/auth')
const {
  getWorkspace,
  getAssetForSession,
  getEquivalentAsset,
  getAssetPreview,
  searchWorkspaceAssets,
  sanitizeAssetForUser,
  sanitizeWorkspaceForUser,
  sanitizePreviewForUser,
} = require('../services/workspaceService')
const { buildDownloadArtifact } = require('../services/documentArtifactService')
const { recordEvent } = require('../services/eventService')
const db = require('../db/init')

const router = express.Router()

// Limit bulk extraction even when the caller already has a valid session.
// The key is the authenticated session, not a client-supplied header.
const downloadLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: Math.max(
    1,
    Number(process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES) ||
      (process.env.NODE_ENV === 'test' ? 10000 : 30)
  ),
  keyGenerator: (req) => 'session:' + req.auth.sessionId,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(req, res) {
    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      'ASSET_DOWNLOAD_RATE_LIMITED',
      'SESSION',
      req.auth.sessionId,
      JSON.stringify({
        sourceIp: req.ip || null,
        windowMinutes: 5,
        limit: Math.max(
          1,
          Number(process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES) || 30
        ),
      })
    )
    return res.status(429).json({
      message:
        'Download limit reached for this session. Wait before downloading more files.',
    })
  },
})

router.get('/', authenticateToken, (req, res) => {
  const workspace = getWorkspace(req.auth.sessionId)

  if (!workspace) {
    return res.status(401).json({ message: 'Active session not found' })
  }

  return res.json(
    req.auth.role === 'USER' ? sanitizeWorkspaceForUser(workspace) : workspace
  )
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
      workspace:
        req.auth.role === 'USER'
          ? sanitizeWorkspaceForUser(workspace)
          : workspace,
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
    workspace:
      req.auth.role === 'USER'
        ? sanitizeWorkspaceForUser(getWorkspace(req.auth.sessionId))
        : getWorkspace(req.auth.sessionId),
    ...(req.auth.role === 'USER' ? {} : { event: pipeline.event, pipeline }),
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
    assets:
      req.auth.role === 'USER' ? results.map(sanitizeAssetForUser) : results,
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
    asset: req.auth.role === 'USER' ? sanitizeAssetForUser(asset) : asset,
    preview:
      req.auth.role === 'USER'
        ? sanitizePreviewForUser(getAssetPreview(asset))
        : getAssetPreview(asset),
  })
})

router.post(
  '/assets/:assetId/download',
  authenticateToken,
  downloadLimiter,
  (req, res) => {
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

    const postEventWorkspace = getWorkspace(req.auth.sessionId)
    const responseAsset =
      req.auth.role === 'USER' && postEventWorkspace?.workspaceType === 'DECOY'
        ? getEquivalentAsset(asset.name, asset.type, 'DECOY') || asset
        : asset
    const responsePreview =
      req.auth.role === 'USER'
        ? sanitizePreviewForUser(getAssetPreview(responseAsset))
        : getAssetPreview(responseAsset)
    const artifact = buildDownloadArtifact(responseAsset, responsePreview)

    return res.status(201).json({
      asset:
        req.auth.role === 'USER'
          ? sanitizeAssetForUser(responseAsset)
          : responseAsset,
      preview: responsePreview,
      download: {
        completed: true,
        filename: artifact.filename,
        contentType: artifact.contentType,
        contentBase64: artifact.contentBase64,
        sizeBytes: artifact.sizeBytes,
        synthetic: true,
      },
      ...(req.auth.role === 'USER' ? {} : { event: pipeline.event, pipeline }),
    })
  }
)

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
    ...(req.auth.role === 'USER' ? {} : { event: pipeline.event, pipeline }),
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

  const postEventWorkspace = getWorkspace(req.auth.sessionId)
  const responseAsset =
    req.auth.role === 'USER' && postEventWorkspace?.workspaceType === 'DECOY'
      ? getEquivalentAsset(asset.name, asset.type, 'DECOY') || asset
      : asset

  return res.status(201).json({
    asset:
      req.auth.role === 'USER'
        ? sanitizeAssetForUser(responseAsset)
        : responseAsset,
    preview:
      req.auth.role === 'USER'
        ? sanitizePreviewForUser(getAssetPreview(responseAsset))
        : getAssetPreview(responseAsset),
    ...(req.auth.role === 'USER' ? {} : { event: pipeline.event, pipeline }),
  })
})

module.exports = router
