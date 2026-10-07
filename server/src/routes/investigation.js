const express = require('express')
const authenticateToken = require('../middleware/auth')
const { getInvestigation } = require('../services/investigationService')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  return res.json(
    getInvestigation(req.auth.sessionId, {
      search: req.query.search,
      eventType: req.query.eventType,
      severity: req.query.severity,
    })
  )
})

module.exports = router
