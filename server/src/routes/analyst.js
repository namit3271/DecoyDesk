const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const db = require('../db/init')

const router = express.Router()

router.get(
  '/sessions',
  authenticateToken,
  authorizeRoles('ADMIN', 'ANALYST'),
  (req, res) => {
    const sessions = db.prepare(
      'SELECT id, user_id, role, risk_score, risk_level, mode, status, started_at, last_activity_at FROM sessions ORDER BY started_at DESC LIMIT 100'
    ).all()

    res.json({ sessions })
  }
)

module.exports = router
