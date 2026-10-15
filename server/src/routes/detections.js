const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { getSessionDetections } = require('../services/detectionService')

const router = express.Router()

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const limit = Number(req.query.limit) || 100

  return res.json({
    detections: getSessionDetections(req.auth.sessionId, limit),
  })
})

module.exports = router
