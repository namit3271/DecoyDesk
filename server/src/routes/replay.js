const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { getReplayTimeline } = require('../services/replayService')
const { resolveTargetSessionId } = require('../services/sessionScope')

const router = express.Router()

router.get(
  '/',
  authenticateToken,
  authorizeRoles('ANALYST', 'ADMIN'),
  (req, res) => {
    const sessionId = resolveTargetSessionId(req)

    if (!sessionId) {
      return res
        .status(404)
        .json({ message: 'Requested session was not found' })
    }

    return res.json({
      sessionId,
      timeline: getReplayTimeline(sessionId),
    })
  }
)

module.exports = router
