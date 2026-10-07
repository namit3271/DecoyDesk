const express = require('express')
const authenticateToken = require('../middleware/auth')
const { getReplayTimeline } = require('../services/replayService')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  return res.json({
    sessionId: req.auth.sessionId,
    timeline: getReplayTimeline(req.auth.sessionId),
  })
})

module.exports = router
