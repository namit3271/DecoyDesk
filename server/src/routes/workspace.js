const express = require('express')
const authenticateToken = require('../middleware/auth')
const {
  getWorkspace,
  getAssetForSession,
} = require('../services/workspaceService')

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

module.exports = router
