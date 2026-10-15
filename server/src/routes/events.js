const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { validateEventPayload } = require('../middleware/validation')
const {
  recordEvent,
  getSessionEvents,
  EVENT_TYPES,
} = require('../services/eventService')

const router = express.Router()

router.post('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const validationError = validateEventPayload(req.body, EVENT_TYPES)

  if (validationError) {
    return res.status(400).json({ message: validationError })
  }

  const {
    eventType,
    action,
    assetId = null,
    source = 'client',
    riskImpact = 0,
    details = {},
  } = req.body

  try {
    const event = recordEvent({
      sessionId: req.auth.sessionId,
      eventType,
      action,
      assetId,
      source,
      riskImpact,
      details,
    })

    return res.status(201).json({ event })
  } catch (error) {
    if (error.message === 'Unsupported event type') {
      return res.status(400).json({ message: error.message })
    }

    console.error(error)
    return res.status(500).json({ message: 'Unable to record event' })
  }
})

router.get('/', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const limit = Number(req.query.limit) || 100
  return res.json({
    events: getSessionEvents(req.auth.sessionId, limit),
  })
})

module.exports = router
