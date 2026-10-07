const express = require('express')
const authenticateToken = require('../middleware/auth')
const { getIncidentReport } = require('../services/reportService')

const router = express.Router()

router.get('/incident', authenticateToken, (req, res) => {
  const report = getIncidentReport(req.auth.sessionId)

  if (!report) {
    return res.status(404).json({ message: 'Incident report not found' })
  }

  res.json(report)
})

module.exports = router
