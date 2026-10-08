const express = require('express')
const rateLimit = require('express-rate-limit')
const authenticateToken = require('../middleware/auth')
const { validateCredentials } = require('../middleware/validation')
const db = require('../db/init')
const {
  createUser,
  authenticateUser,
  createSession,
  createToken,
  endSession,
} = require('../services/authService')

const router = express.Router()

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 100 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message: 'Too many authentication attempts. Please try again later.',
  },
})

router.post('/register', authLimiter, async (req, res) => {
  const { username, password } = req.body
  const validationError = validateCredentials(username, password)

  if (validationError) {
    return res.status(400).json({ message: validationError })
  }

  try {
    const user = await createUser({ username, password, role: 'USER' })
    return res.status(201).json({
      message: 'User registered successfully',
      user,
    })
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ message: 'Username already exists' })
    }

    console.error(error)
    return res.status(500).json({ message: 'Unable to register user' })
  }
})

router.post('/login', authLimiter, async (req, res) => {
  const { username, password } = req.body
  const validationError = validateCredentials(username, password)

  if (validationError) {
    return res.status(400).json({ message: validationError })
  }

  try {
    const user = await authenticateUser(username, password)

    if (!user) {
      db.prepare(
        'INSERT INTO audit_logs (action, target_type, target_id, details_json) VALUES (?, ?, ?, ?)'
      ).run(
        'LOGIN_FAILED',
        'USER',
        username.trim(),
        JSON.stringify({ username: username.trim() })
      )

      return res.status(401).json({ message: 'Invalid username or password' })
    }

    const session = createSession(user, req)
    const token = createToken(user, session)
    const initialRisk = db
      .prepare(
        "SELECT reasons_json FROM risk_assessments WHERE session_id = ? AND stage = 'INITIAL' ORDER BY created_at DESC LIMIT 1"
      )
      .get(session.id)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, session.id, 'LOGIN_SUCCESS', 'SESSION', session.id)

    return res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
      session: {
        id: session.id,
        riskScore: session.risk_score,
        riskLevel: session.risk_level,
        mode: session.mode,
        status: session.status,
        reasons: JSON.parse(initialRisk?.reasons_json || '[]'),
      },
    })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ message: 'Unable to process login' })
  }
})

router.get('/me', authenticateToken, (req, res) => {
  const result = db
    .prepare(
      'SELECT u.id, u.username, u.role, u.is_active, s.id AS session_id, s.risk_score, s.risk_level, s.mode, s.status FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = ? AND s.id = ?'
    )
    .get(req.auth.userId, req.auth.sessionId)

  if (!result) {
    return res.status(404).json({ message: 'Authenticated session not found' })
  }

  return res.json({
    user: {
      id: result.id,
      username: result.username,
      role: result.role,
      isActive: result.is_active === 1,
    },
    session: {
      id: result.session_id,
      riskScore: result.risk_score,
      riskLevel: result.risk_level,
      mode: result.mode,
      status: result.status,
    },
  })
})

router.get('/sessions', authenticateToken, (req, res) => {
  const sessions = db
    .prepare(
      'SELECT id, role, risk_score, risk_level, mode, status, started_at, ended_at, last_activity_at FROM sessions WHERE user_id = ? ORDER BY started_at DESC'
    )
    .all(req.auth.userId)

  return res.json({ sessions })
})

router.post('/heartbeat', authenticateToken, (req, res) => {
  db.prepare(
    "UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
  ).run(req.auth.sessionId)

  const session = db
    .prepare(
      'SELECT id, risk_score, risk_level, mode, status, started_at, last_activity_at FROM sessions WHERE id = ?'
    )
    .get(req.auth.sessionId)

  return res.json({ session })
})

router.post('/logout', authenticateToken, (req, res) => {
  endSession(req.auth.sessionId)
  return res.json({ message: 'Session ended successfully' })
})

module.exports = router
