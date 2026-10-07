const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const db = require('../db/init')

const router = express.Router()

router.get(
  '/users',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const users = db.prepare(
      'SELECT id, username, role, is_active, created_at FROM users ORDER BY id DESC'
    ).all()

    res.json({ users })
  }
)

module.exports = router
