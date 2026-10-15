const express = require('express')
const crypto = require('crypto')
const rateLimit = require('express-rate-limit')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const { validateCredentials } = require('../middleware/validation')
const db = require('../db/init')
const {
  createUser,
  authenticateUser,
  createSession,
  createToken,
  endSession,
} = require('../services/authService')
const { adminMfaSetupKey } = require('../config')
const {
  isAdminMfaEnabled,
  beginAdminEnrollment,
  enableAdminMfa,
  createLoginChallenge,
  consumeLoginChallenge,
} = require('../services/adminMfaService')

const router = express.Router()

function shouldEnforceAdminMfa() {
  return (
    process.env.NODE_ENV !== 'test' ||
    process.env.ENABLE_ADMIN_MFA_IN_TESTS === '1'
  )
}

function setupKeyMatches(candidate) {
  if (!adminMfaSetupKey || typeof candidate !== 'string' || !candidate)
    return false
  const expectedHash = crypto
    .createHash('sha256')
    .update(adminMfaSetupKey)
    .digest()
  const candidateHash = crypto.createHash('sha256').update(candidate).digest()
  return crypto.timingSafeEqual(expectedHash, candidateHash)
}

function auditAuthAction(user, req, action, details = {}) {
  db.prepare(
    'INSERT INTO audit_logs (user_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?)'
  ).run(
    user?.id || null,
    action,
    'USER',
    user?.id ? String(user.id) : null,
    JSON.stringify(details)
  )
}

function issueAuthenticatedSession(
  user,
  req,
  res,
  { mfaVerified = false } = {}
) {
  const session = createSession(user, req)
  const token = createToken(user, session)
  const initialRisk = db
    .prepare(
      "SELECT reasons_json FROM risk_assessments WHERE session_id = ? AND stage = 'INITIAL' ORDER BY created_at DESC LIMIT 1"
    )
    .get(session.id)

  const successfulLoginAudit = db
    .prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(
      user.id,
      session.id,
      'LOGIN_SUCCESS',
      'SESSION',
      session.id,
      JSON.stringify({
        ipAddress: req.ip || null,
        userAgent: (req.get('user-agent') || '').slice(0, 512) || null,
        mfaVerified,
      })
    )

  if (mfaVerified) {
    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      user.id,
      session.id,
      'ADMIN_MFA_VERIFIED',
      'SESSION',
      session.id,
      JSON.stringify({ method: 'TOTP', verifiedAtLogin: true })
    )
  }

  // A successful login after an IP-scoped password-spray pattern should create
  // real detection evidence, raise session risk, apply policy, and alert admins.
  // Detection failures must not turn a valid credential check into a login outage.
  try {
    const {
      correlateSuccessfulLoginAfterIpSpray,
    } = require('../services/loginCorrelationService')
    correlateSuccessfulLoginAfterIpSpray({
      user,
      sessionId: session.id,
      sourceIp: req.ip || null,
      successfulLoginAuditId: Number(successfulLoginAudit.lastInsertRowid),
    })
  } catch (error) {
    console.error(
      'Unable to correlate successful login with suspicious IP activity',
      error
    )
  }

  const currentSession =
    db
      .prepare(
        'SELECT id, risk_score, risk_level, mode, status FROM sessions WHERE id = ?'
      )
      .get(session.id) || session

  return res.json({
    message: 'Login successful',
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      ...(user.role === 'ADMIN'
        ? { mfaEnabled: isAdminMfaEnabled(user.id) }
        : {}),
    },
    session:
      user.role === 'USER'
        ? { id: currentSession.id, status: currentSession.status }
        : {
            id: currentSession.id,
            riskScore: currentSession.risk_score,
            riskLevel: currentSession.risk_level,
            mode: currentSession.mode,
            status: currentSession.status,
            reasons: JSON.parse(initialRisk?.reasons_json || '[]'),
          },
  })
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit:
    process.env.NODE_ENV === 'test'
      ? Math.max(100, Number(process.env.E2E_AUTH_RATE_LIMIT) || 100)
      : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message: 'Too many authentication attempts. Please try again later.',
  },
})

// Keep a second, account-scoped budget so password spraying cannot avoid every
// limit simply by rotating source IPs. Successful logins do not consume budget.
const accountLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.max(1, Number(process.env.AUTH_ACCOUNT_FAILURE_LIMIT) || 10),
  skipSuccessfulRequests: true,
  skip: (req) =>
    typeof req.body?.username !== 'string' || !req.body.username.trim(),
  keyGenerator: (req) => {
    const normalizedUsername = req.body.username.trim().toLowerCase()
    const key = crypto
      .createHash('sha256')
      .update(normalizedUsername)
      .digest('hex')
    return 'account:' + key
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message:
      'Too many failed attempts for this account. Wait before trying again.',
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

router.post('/admin-mfa/setup', authLimiter, async (req, res) => {
  const { username, password, setupKey } = req.body
  const validationError = validateCredentials(username, password)
  if (validationError) return res.status(400).json({ message: validationError })

  if (!adminMfaSetupKey) {
    return res.status(503).json({
      message: 'Administrator MFA bootstrap is not configured on this device.',
    })
  }

  try {
    const user = await authenticateUser(username, password)
    if (!user || user.role !== 'ADMIN' || !setupKeyMatches(setupKey)) {
      return res
        .status(401)
        .json({ message: 'Unable to authorize administrator setup.' })
    }

    if (isAdminMfaEnabled(user.id)) {
      return res.status(409).json({
        message: 'Authenticator is already enabled for this administrator.',
      })
    }

    const enrollment = beginAdminEnrollment(user)
    auditAuthAction(user, req, 'ADMIN_MFA_ENROLLMENT_STARTED')
    return res.json({
      message:
        'Authenticator enrollment started. Add this account in Microsoft Authenticator.',
      secret: enrollment.secret,
      otpauthUrl: enrollment.otpauthUrl,
    })
  } catch (error) {
    console.error(error)
    return res
      .status(500)
      .json({ message: 'Unable to start authenticator setup.' })
  }
})

router.post('/admin-mfa/confirm-setup', authLimiter, async (req, res) => {
  const { username, password, setupKey, code } = req.body
  const validationError = validateCredentials(username, password)
  if (validationError) return res.status(400).json({ message: validationError })
  if (!/^\d{6}$/.test(String(code || ''))) {
    return res.status(400).json({
      message: 'Enter the six-digit code from Microsoft Authenticator.',
    })
  }

  try {
    const user = await authenticateUser(username, password)
    if (!user || user.role !== 'ADMIN' || !setupKeyMatches(setupKey)) {
      return res
        .status(401)
        .json({ message: 'Unable to authorize administrator setup.' })
    }

    if (!enableAdminMfa(user.id, code)) {
      return res.status(401).json({
        message:
          'The authenticator code is invalid or expired. Try the latest code.',
      })
    }

    auditAuthAction(user, req, 'ADMIN_MFA_ENABLED')
    return issueAuthenticatedSession(user, req, res, { mfaVerified: true })
  } catch (error) {
    console.error(error)
    return res
      .status(500)
      .json({ message: 'Unable to verify authenticator setup.' })
  }
})

router.post('/admin-mfa/verify-login', authLimiter, async (req, res) => {
  const { challengeToken, code } = req.body
  if (
    typeof challengeToken !== 'string' ||
    !/^\d{6}$/.test(String(code || ''))
  ) {
    return res.status(400).json({
      message:
        'A login challenge and six-digit authenticator code are required.',
    })
  }

  try {
    const userId = consumeLoginChallenge(challengeToken, code)
    if (!userId) {
      return res.status(401).json({
        message: 'The authenticator code is invalid, expired, or already used.',
      })
    }

    const user = db
      .prepare('SELECT id, username, role, is_active FROM users WHERE id = ?')
      .get(userId)

    if (!user || user.role !== 'ADMIN' || user.is_active !== 1) {
      return res
        .status(401)
        .json({ message: 'Unable to complete administrator authentication.' })
    }

    auditAuthAction(user, req, 'ADMIN_MFA_LOGIN_VERIFIED')
    return issueAuthenticatedSession(user, req, res, { mfaVerified: true })
  } catch (error) {
    console.error(error)
    return res
      .status(500)
      .json({ message: 'Unable to verify authenticator code.' })
  }
})

router.post('/login', authLimiter, accountLoginLimiter, async (req, res) => {
  const { username, password } = req.body
  const validationError = validateCredentials(username, password)

  if (validationError) {
    return res.status(400).json({ message: validationError })
  }

  try {
    const user = await authenticateUser(username, password)

    if (!user) {
      const ipAddress = req.ip || 'unknown'
      const userAgent = (req.get('user-agent') || '').slice(0, 512) || null

      // Preserve the account-level trail used by initial-risk scoring.
      db.prepare(
        'INSERT INTO audit_logs (action, target_type, target_id, details_json) VALUES (?, ?, ?, ?)'
      ).run(
        'LOGIN_FAILED',
        'USER',
        username.trim(),
        JSON.stringify({ username: username.trim(), ipAddress, userAgent })
      )

      // Add a separate IP-scoped signal to identify password spraying across
      // multiple usernames. Credentials and password values are never logged.
      db.prepare(
        'INSERT INTO audit_logs (action, target_type, target_id, details_json) VALUES (?, ?, ?, ?)'
      ).run(
        'LOGIN_FAILED',
        'IP',
        ipAddress,
        JSON.stringify({ username: username.trim(), userAgent })
      )

      return res.status(401).json({ message: 'Invalid username or password' })
    }

    if (user.role === 'ADMIN' && shouldEnforceAdminMfa()) {
      if (!isAdminMfaEnabled(user.id)) {
        auditAuthAction(user, req, 'ADMIN_MFA_SETUP_REQUIRED')
        return res.json({
          mfaSetupRequired: true,
          message:
            'Administrator authenticator enrollment is required before access is granted.',
          user: { id: user.id, username: user.username, role: user.role },
        })
      }

      const challengeToken = createLoginChallenge(user.id)
      auditAuthAction(user, req, 'ADMIN_MFA_CHALLENGE_CREATED')
      return res.json({
        mfaRequired: true,
        message: 'Enter the six-digit code from your authenticator app.',
        challengeToken,
        user: { id: user.id, username: user.username, role: user.role },
      })
    }

    return issueAuthenticatedSession(user, req, res)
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
      ...(result.role === 'ADMIN'
        ? { mfaEnabled: isAdminMfaEnabled(result.id) }
        : {}),
    },
    session:
      result.role === 'USER'
        ? {
            id: result.session_id,
            status: result.status,
          }
        : {
            id: result.session_id,
            riskScore: result.risk_score,
            riskLevel: result.risk_level,
            mode: result.mode,
            status: result.status,
          },
  })
})

router.get(
  '/sessions',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const sessions = db
      .prepare(
        'SELECT id, role, risk_score, risk_level, mode, status, started_at, ended_at, last_activity_at FROM sessions WHERE user_id = ? ORDER BY started_at DESC'
      )
      .all(req.auth.userId)

    return res.json({ sessions })
  }
)

router.post('/heartbeat', authenticateToken, (req, res) => {
  db.prepare(
    "UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'"
  ).run(req.auth.sessionId)

  const session = db
    .prepare(
      'SELECT id, risk_score, risk_level, mode, status, started_at, last_activity_at FROM sessions WHERE id = ?'
    )
    .get(req.auth.sessionId)

  if (req.auth.role === 'USER') {
    return res.json({
      session: {
        id: session.id,
        status: session.status,
        last_activity_at: session.last_activity_at,
      },
    })
  }

  return res.json({ session })
})

router.post('/logout', authenticateToken, (req, res) => {
  endSession(req.auth.sessionId)
  return res.json({ message: 'Session ended successfully' })
})

module.exports = router
