const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { getMitreMapping } = require('../services/mitreService')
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
      mappings: getMitreMapping(sessionId),
    })
  }
)

module.exports = router
