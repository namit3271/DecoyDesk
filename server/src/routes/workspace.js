const express = require('express')
const authenticateToken = require('../middleware/auth')
const {
  getWorkspace,
  getAssetForSession,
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

router.get('/assets/:assetId', authenticateToken, (req, res) => {
  const asset = getAssetForSession(
    req.auth.sessionId,
    req.params.assetId
  )

  if (!asset) {
    return res.status(404).json({
      message: 'Asset is not available in the current workspace',
    })
  }

  return res.json({ asset })
})

router.post('/assets/:assetId/open', authenticateToken, (req, res) => {
  const asset = getAssetForSession(
    req.auth.sessionId,
    req.params.assetId
  )

  if (!asset) {
    return res.status(404).json({
      message: 'Asset is not available in the current workspace',
    })
  }

  const event = recordEvent({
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
    event,
  })
})

module.exports = router
