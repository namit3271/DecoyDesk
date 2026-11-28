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
  getAssetFolder,
} = require('../services/workspaceService')
const {
  recordAssetViewAndResolve,
} = require('../services/workspaceAccessService')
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

  const access = recordAssetViewAndResolve({
    sessionId: req.auth.sessionId,
    asset,
    sourceIp: req.ip || null,
  })

  if (!access.allowed) {
    return res.status(access.status).json({
      code: access.code,
      message: access.message,
    })
  }

  const responseAsset = {
    ...access.responseAsset,
    folder: getAssetFolder(access.responseAsset),
  }
  const preview = getAssetPreview(responseAsset)

  return res.json({
    asset:
      req.auth.role === 'USER'
        ? sanitizeAssetForUser(responseAsset)
        : responseAsset,
    preview:
      req.auth.role === 'USER' ? sanitizePreviewForUser(preview) : preview,
    ...(req.auth.role === 'USER'
      ? {}
      : { event: access.pipeline.event, pipeline: access.pipeline }),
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

    // The event pipeline is synchronous: a detection can change the session
    // policy before the file artifact is prepared. Re-read the session after
    // detection so every role observes the final policy decision for this request.
    const postEventSession = db
      .prepare(
        'SELECT risk_score, risk_level, mode, status FROM sessions WHERE id = ?'
      )
      .get(req.auth.sessionId)

    if (!postEventSession || postEventSession.status !== 'ACTIVE') {
      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'ASSET_DOWNLOAD_POLICY_BLOCKED',
        'ASSET',
        asset.id,
        JSON.stringify({
          reason: 'SESSION_NOT_ACTIVE_AFTER_DETECTION',
          requestedWorkspaceType: asset.workspace_type,
          sourceIp: req.ip || null,
        })
      )

      return res.status(401).json({ message: 'Session is no longer active' })
    }

    const highRiskSession = ['HIGH', 'CRITICAL'].includes(
      postEventSession.risk_level
    )

    if (highRiskSession && postEventSession.mode !== 'DECEPTION') {
      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'ASSET_DOWNLOAD_POLICY_BLOCKED',
        'ASSET',
        asset.id,
        JSON.stringify({
          reason: 'HIGH_RISK_POLICY_MISMATCH',
          requestedAssetId: asset.id,
          requestedWorkspaceType: asset.workspace_type,
          deliveredAssetId: null,
          deliveredWorkspaceType: null,
          riskScore: postEventSession.risk_score,
          riskLevel: postEventSession.risk_level,
          mode: postEventSession.mode,
          sourceIp: req.ip || null,
        })
      )

      return res.status(403).json({
        code: 'HIGH_RISK_POLICY_MISMATCH',
        message:
          'Download blocked because a HIGH or CRITICAL risk session is not in the required DECEPTION mode.',
      })
    }

    const isSensitiveAsset = ['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    const recentDownloadBurst =
      postEventSession.mode === 'MONITORED'
        ? db
            .prepare(
              "SELECT id FROM detections WHERE session_id = ? AND rule_name = 'DOWNLOAD_BURST' AND created_at >= datetime('now', '-5 minutes') LIMIT 1"
            )
            .get(req.auth.sessionId)
        : null
    const monitoredDownloadBlock =
      postEventSession.mode === 'MONITORED' &&
      (isSensitiveAsset || Boolean(recentDownloadBurst))

    if (monitoredDownloadBlock) {
      const blockReason = recentDownloadBurst
        ? 'MONITORED_DOWNLOAD_BURST'
        : 'MONITORED_SENSITIVE_DOWNLOAD'

      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'ASSET_DOWNLOAD_POLICY_BLOCKED',
        'ASSET',
        asset.id,
        JSON.stringify({
          reason: blockReason,
          triggeringRule: recentDownloadBurst ? 'DOWNLOAD_BURST' : null,
          requestedAssetId: asset.id,
          requestedWorkspaceType: asset.workspace_type,
          sensitivity: asset.sensitivity,
          deliveredAssetId: null,
          deliveredWorkspaceType: null,
          riskScore: postEventSession.risk_score,
          riskLevel: postEventSession.risk_level,
          mode: postEventSession.mode,
          sourceIp: req.ip || null,
        })
      )

      return res.status(403).json({
        code: 'MONITORED_DOWNLOAD_BLOCKED',
        message:
          'Download blocked: the session is under enhanced monitoring and this request matches a restricted download policy.',
      })
    }

    let responseAsset = asset
    let policyDecision = 'ALLOW_NORMAL'

    if (postEventSession.mode === 'DECEPTION') {
      // A high-risk session must never receive the normal backing copy. This
      // applies to ADMIN and USER alike, including the request that first
      // caused the policy transition.
      const decoyAsset = getEquivalentAsset(asset.name, asset.type, 'DECOY')

      if (!decoyAsset || decoyAsset.workspace_type !== 'DECOY') {
        db.prepare(
          'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          req.auth.userId,
          req.auth.sessionId,
          'ASSET_DOWNLOAD_POLICY_BLOCKED',
          'ASSET',
          asset.id,
          JSON.stringify({
            reason: 'DECOY_COPY_UNAVAILABLE',
            requestedAssetId: asset.id,
            requestedWorkspaceType: asset.workspace_type,
            deliveredAssetId: null,
            deliveredWorkspaceType: null,
            riskScore: postEventSession.risk_score,
            riskLevel: postEventSession.risk_level,
            mode: postEventSession.mode,
            sourceIp: req.ip || null,
          })
        )

        return res.status(403).json({
          code: 'DECEPTION_COPY_UNAVAILABLE',
          message:
            'Download blocked because the active deception policy has no safe decoy copy for this asset.',
        })
      }

      responseAsset = decoyAsset
      policyDecision = 'ALLOW_DECOY'
    } else if (asset.workspace_type !== 'NORMAL') {
      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'ASSET_DOWNLOAD_POLICY_BLOCKED',
        'ASSET',
        asset.id,
        JSON.stringify({
          reason: 'WORKSPACE_MODE_MISMATCH',
          requestedWorkspaceType: asset.workspace_type,
          deliveredAssetId: null,
          deliveredWorkspaceType: null,
          riskScore: postEventSession.risk_score,
          riskLevel: postEventSession.risk_level,
          mode: postEventSession.mode,
          sourceIp: req.ip || null,
        })
      )

      return res.status(403).json({
        code: 'WORKSPACE_MODE_MISMATCH',
        message:
          'Download blocked because the requested asset does not match the active workspace policy.',
      })
    }

    const responsePreview =
      req.auth.role === 'USER'
        ? sanitizePreviewForUser(getAssetPreview(responseAsset))
        : getAssetPreview(responseAsset)
    const artifact = buildDownloadArtifact(responseAsset, responsePreview)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      'ASSET_DOWNLOAD_POLICY_DECISION',
      'ASSET',
      asset.id,
      JSON.stringify({
        decision: policyDecision,
        requestedAssetId: asset.id,
        deliveredAssetId: responseAsset.id,
        requestedWorkspaceType: asset.workspace_type,
        deliveredWorkspaceType: responseAsset.workspace_type,
        riskScore: postEventSession.risk_score,
        riskLevel: postEventSession.risk_level,
        mode: postEventSession.mode,
        sourceIp: req.ip || null,
        sizeBytes: artifact.sizeBytes,
      })
    )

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

  const access = recordAssetViewAndResolve({
    sessionId: req.auth.sessionId,
    asset,
    sourceIp: req.ip || null,
  })

  if (!access.allowed) {
    return res.status(access.status).json({
      code: access.code,
      message: access.message,
    })
  }

  const responseAsset = {
    ...access.responseAsset,
    folder: getAssetFolder(access.responseAsset),
  }
  const preview = getAssetPreview(responseAsset)

  return res.status(201).json({
    asset:
      req.auth.role === 'USER'
        ? sanitizeAssetForUser(responseAsset)
        : responseAsset,
    preview:
      req.auth.role === 'USER' ? sanitizePreviewForUser(preview) : preview,
    ...(req.auth.role === 'USER'
      ? {}
      : { event: access.pipeline.event, pipeline: access.pipeline }),
  })
})

module.exports = router
