const express = require('express')
const authenticateToken = require('../middleware/auth')
const { runScenario } = require('../services/simulatorService')

const router = express.Router()

router.post('/run', authenticateToken, (req, res) => {
  const { scenario } = req.body

  if (!['SUSPICIOUS_BURST', 'DECOY_INTERACTION'].includes(scenario)) {
    return res.status(400).json({ message: 'Unsupported scenario' })
  }

  try {
    return res.status(201).json(runScenario(req.auth.sessionId, scenario))
  } catch (error) {
    if (
      error.message === 'DECOY_SCENARIO_REQUIRES_DECEPTION_MODE' ||
      error.message === 'NO_DECOY_ASSET_AVAILABLE'
    ) {
      return res.status(409).json({ message: error.message })
    }

    console.error(error)
    return res.status(500).json({ message: 'Unable to run scenario' })
  }
})

module.exports = router
