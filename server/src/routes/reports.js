const express = require('express')
const authenticateToken = require('../middleware/auth')
const {
  getIncidentReport,
  getIncidentEvidenceCsv,
} = require('../services/reportService')

const router = express.Router()

router.get('/incident', authenticateToken, (req, res) => {
  const report = getIncidentReport(req.auth.sessionId)

  if (!report) {
    return res.status(404).json({ message: 'Incident report not found' })
  }

  res.json(report)
})

router.get('/incident.csv', authenticateToken, (req, res) => {
  const csv = getIncidentEvidenceCsv(req.auth.sessionId)

  if (csv === null) {
    return res.status(404).json({ message: 'Incident report not found' })
  }

  res
    .type('text/csv')
    .set('Content-Disposition', 'attachment; filename="decoydesk-incident-evidence.csv"')
    .send(csv)
})

module.exports = router
