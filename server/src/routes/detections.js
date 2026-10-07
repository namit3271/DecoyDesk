const express = require('express')
const authenticateToken = require('../middleware/auth')
const { getSessionDetections } = require('../services/detectionService')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  const limit = Number(req.query.limit) || 100

  return res.json({
    detections: getSessionDetections(req.auth.sessionId, limit),
  })
})

module.exports = router
