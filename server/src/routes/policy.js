const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { evaluateSessionPolicy } = require('../services/policyService')

const router = express.Router()

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const policy = evaluateSessionPolicy(req.auth.sessionId)

  if (!policy) {
    return res.status(404).json({ message: 'Session policy not found' })
  }

  return res.json(policy)
})

module.exports = router
