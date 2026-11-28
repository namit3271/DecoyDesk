const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const {
  getSimulationSession,
  runScenario,
  getSimulationScorecards,
} = require('../services/simulatorService')

const router = express.Router()

const SUPPORTED_SCENARIOS = [
  'NORMAL_ACTIVITY',
  'SUSPICIOUS_BURST',
  'CREDENTIAL_ABUSE',
  'PRIVILEGE_ABUSE',
  'DECOY_INTERACTION',
]

router.post(
  '/session',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res) => {
    try {
      const session = await getSimulationSession(
        req.auth.userId,
        req.auth.sessionId,
        req
      )

      return res.status(201).json({
        session,
        simulated: true,
        message:
          'A separate synthetic USER session is ready for controlled scenarios.',
      })
    } catch (error) {
      if (
        error.message === 'ADMIN_ACCOUNT_NOT_AVAILABLE' ||
        error.message === 'SIMULATION_ACCOUNT_NOT_AVAILABLE'
      ) {
        return res.status(409).json({ message: error.message })
      }

      console.error(error)
      return res
        .status(500)
        .json({ message: 'Unable to create simulation session' })
    }
  }
)

router.get(
  '/scorecards/:sessionId',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const sessionId =
      typeof req.params.sessionId === 'string'
        ? req.params.sessionId.trim()
        : ''
    if (!sessionId) {
      return res
        .status(400)
        .json({ message: 'A simulation sessionId is required' })
    }

    const scorecards = getSimulationScorecards(sessionId, req.auth.userId)
    if (!scorecards) {
      return res
        .status(404)
        .json({ message: 'Active simulation session not found' })
    }
    return res.json({ scorecards })
  }
)

router.post('/run', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const { scenario, sessionId } = req.body || {}

  if (!SUPPORTED_SCENARIOS.includes(scenario)) {
    return res.status(400).json({ message: 'Unsupported scenario' })
  }

  if (typeof sessionId !== 'string' || !sessionId.trim()) {
    return res
      .status(400)
      .json({ message: 'A simulation sessionId is required' })
  }

  try {
    return res
      .status(201)
      .json(
        runScenario(
          sessionId.trim(),
          scenario,
          req.auth.userId,
          req.auth.sessionId
        )
      )
  } catch (error) {
    if (error.message === 'SIMULATION_SESSION_NOT_FOUND') {
      return res
        .status(404)
        .json({ message: 'Active simulation session not found' })
    }

    if (
      error.message === 'DECOY_SCENARIO_REQUIRES_DECEPTION_MODE' ||
      error.message === 'NO_DECOY_ASSET_AVAILABLE' ||
      error.message === 'INSUFFICIENT_SENSITIVE_ASSETS'
    ) {
      return res.status(409).json({ message: error.message })
    }

    console.error(error)
    return res.status(500).json({ message: 'Unable to run scenario' })
  }
})

module.exports = router
