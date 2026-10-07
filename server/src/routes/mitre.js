const express = require('express')
const authenticateToken = require('../middleware/auth')
const { getMitreMapping } = require('../services/mitreService')

const router = express.Router()

router.get('/', authenticateToken, (req, res) => {
  return res.json({
    sessionId: req.auth.sessionId,
    mappings: getMitreMapping(req.auth.sessionId),
  })
})

module.exports = router
