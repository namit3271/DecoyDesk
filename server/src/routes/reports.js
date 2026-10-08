const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const {
  getIncidentReport,
  getIncidentEvidenceCsv,
} = require('../services/reportService')
const { resolveTargetSessionId } = require('../services/sessionScope')

const router = express.Router()

router.get(
  '/incident',
  authenticateToken,
  authorizeRoles('ANALYST', 'ADMIN'),
  (req, res) => {
    const sessionId = resolveTargetSessionId(req)

    if (!sessionId) {
      return res
        .status(404)
        .json({ message: 'Requested session was not found' })
    }

    const report = getIncidentReport(sessionId)

    if (!report) {
      return res.status(404).json({ message: 'Incident report not found' })
    }

    res.json(report)
  }
)

router.get(
  '/incident.csv',
  authenticateToken,
  authorizeRoles('ANALYST', 'ADMIN'),
  (req, res) => {
    const sessionId = resolveTargetSessionId(req)

    if (!sessionId) {
      return res
        .status(404)
        .json({ message: 'Requested session was not found' })
    }

    const csv = getIncidentEvidenceCsv(sessionId)

    if (csv === null) {
      return res.status(404).json({ message: 'Incident report not found' })
    }

    res
      .type('text/csv')
      .set(
        'Content-Disposition',
        'attachment; filename="decoydesk-incident-evidence.csv"'
      )
      .send(csv)
  }
)

module.exports = router
