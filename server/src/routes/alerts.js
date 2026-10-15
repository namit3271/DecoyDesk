const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const {
  getSessionAlerts,
  acknowledgeAlert,
} = require('../services/alertService')

const router = express.Router()

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const limit = Number(req.query.limit) || 100

  return res.json({
    alerts: getSessionAlerts(req.auth.sessionId, limit),
  })
})

router.post('/:alertId/acknowledge', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const alertId = Number(req.params.alertId)

  if (!Number.isInteger(alertId) || alertId < 1) {
    return res
      .status(400)
      .json({ message: 'alertId must be a positive integer' })
  }

  const alert = acknowledgeAlert(req.auth.sessionId, alertId)

  if (!alert) {
    return res.status(404).json({ message: 'Open alert not found' })
  }

  return res.json({ alert })
})

module.exports = router
