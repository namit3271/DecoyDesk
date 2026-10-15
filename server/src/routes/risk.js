const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { getSessionRisk } = require('../services/riskService')

const router = express.Router()

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const risk = getSessionRisk(req.auth.sessionId)

  if (!risk) {
    return res.status(404).json({ message: 'Session risk not found' })
  }

  return res.json(risk)
})

module.exports = router
