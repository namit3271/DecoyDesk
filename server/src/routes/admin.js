const express = require('express')
const crypto = require('crypto')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const requireTrustedAdminSession = authorizeRoles.requireTrustedAdminSession
const db = require('../db/init')
const { EVENT_TYPES } = require('../services/eventService')
const {
  validateAsset,
  validateCredentials,
  validateDetectionRule,
  validateRole,
} = require('../middleware/validation')
const { createUser } = require('../services/authService')
const { SIMULATION_USERNAME_PREFIX } = require('../services/simulatorService')

const router = express.Router()

router.get('/users', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  const users = db
    .prepare(
      'SELECT id, username, role, is_active, created_at FROM users WHERE username NOT LIKE ? ORDER BY id DESC'
    )
    .all(SIMULATION_USERNAME_PREFIX + '%')

  res.json({ users })
})

router.post(
  '/users',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  async (req, res) => {
    const { username, password, role = 'USER' } = req.body

    const credentialError = validateCredentials(username, password)
    const roleError = validateRole(role)

    if (credentialError || roleError) {
      return res.status(400).json({
        message: credentialError || roleError,
      })
    }

    if (username.trim().toLowerCase().startsWith(SIMULATION_USERNAME_PREFIX)) {
      return res.status(400).json({
        message: 'This username prefix is reserved for controlled simulations',
      })
    }

    try {
      const user = await createUser({
        username,
        password,
        role,
      })

      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'USER_CREATED',
        'USER',
        String(user.id),
        JSON.stringify({
          username: user.username,
          role: user.role,
        })
      )

      return res.status(201).json({ user })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return res.status(409).json({ message: 'Username already exists' })
      }

      console.error(error)
      return res.status(500).json({ message: 'Unable to create user' })
    }
  }
)

router.get(
  '/security-investigation',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 300, 1), 500)
    const logs = db
      .prepare(
        'SELECT a.id, a.user_id, a.session_id, a.action, a.target_type, a.target_id, a.details_json, a.created_at, u.username AS account_username, s.role AS session_role, s.status AS session_status, s.risk_level AS session_risk_level, s.is_simulation AS session_is_simulation FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN sessions s ON s.id = a.session_id ORDER BY a.id DESC LIMIT ?'
      )
      .all(limit)
    // LOGIN_FAILED is intentionally stored twice: once against the attempted
    // account and once against the source IP for correlation. Show the account
    // record in the timeline to avoid double-counting a single login attempt.
    const activity = logs
      .filter(
        (log) => !(log.action === 'LOGIN_FAILED' && log.target_type === 'IP')
      )
      .map((log) => {
        let details = {}
        try {
          details = JSON.parse(log.details_json || '{}')
        } catch {
          details = {}
        }
        return {
          ...log,
          username:
            log.session_is_simulation === 1
              ? 'DecoyDesk Simulation'
              : log.account_username ||
                details.username ||
                (log.target_type === 'USER' ? log.target_id : null) ||
                'Unknown account',
          sourceIp:
            details.ipAddress ||
            details.ip ||
            (log.target_type === 'IP' ? log.target_id : null) ||
            'Not recorded',
          userAgent: details.userAgent || null,
          details,
        }
      })
    const alerts = db
      .prepare(
        "SELECT a.id, a.session_id, a.detection_id, a.severity, a.title, a.message, a.status, a.created_at, a.acknowledged_at, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.is_simulation FROM alerts a JOIN sessions s ON s.id = a.session_id JOIN users u ON u.id = s.user_id ORDER BY a.id DESC LIMIT ?"
      )
      .all(limit)
    const sessions = db
      .prepare(
        "SELECT s.id, s.user_id, CASE WHEN s.is_simulation = 1 THEN 'DecoyDesk Simulation' ELSE u.username END AS username, s.role, s.risk_score, s.risk_level, s.mode, s.status, s.started_at, s.ended_at, s.last_activity_at, s.is_simulation FROM sessions s JOIN users u ON u.id = s.user_id ORDER BY s.started_at DESC LIMIT ?"
      )
      .all(limit)
    return res.json({ activity, alerts, sessions })
  }
)

router.get(
  '/audit-logs',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500)

    const logs = db
      .prepare(
        'SELECT id, user_id, session_id, action, target_type, target_id, details_json, created_at FROM audit_logs ORDER BY id DESC LIMIT ?'
      )
      .all(limit)

    res.json({ logs })
  }
)

router.patch(
  '/users/:userId/status',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const userId = Number(req.params.userId)
    const { isActive } = req.body

    if (
      !Number.isInteger(userId) ||
      userId < 1 ||
      typeof isActive !== 'boolean'
    ) {
      return res.status(400).json({
        message:
          'userId must be a positive integer and isActive must be boolean',
      })
    }

    if (userId === req.auth.userId) {
      return res.status(400).json({
        message: 'An administrator cannot deactivate the current account',
      })
    }

    const user = db
      .prepare('SELECT id, username, role, is_active FROM users WHERE id = ?')
      .get(userId)

    if (!user) {
      return res.status(404).json({ message: 'User not found' })
    }

    if (user.username.toLowerCase().startsWith(SIMULATION_USERNAME_PREFIX)) {
      return res.status(403).json({
        message: 'System simulation accounts cannot be changed here',
      })
    }

    db.prepare(
      'UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(isActive ? 1 : 0, userId)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      'USER',
      String(userId),
      JSON.stringify({ username: user.username })
    )

    return res.json({
      user: {
        ...user,
        is_active: isActive ? 1 : 0,
      },
    })
  }
)

router.patch(
  '/users/:userId/role',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const userId = Number(req.params.userId)
    const { role } = req.body
    const validationError = validateRole(role)

    if (!Number.isInteger(userId) || userId < 1 || validationError) {
      return res.status(400).json({
        message: validationError || 'userId must be a positive integer',
      })
    }

    if (userId === req.auth.userId) {
      return res.status(400).json({
        message: 'An administrator cannot change the current account role',
      })
    }

    const user = db
      .prepare('SELECT id, username, role, is_active FROM users WHERE id = ?')
      .get(userId)

    if (!user) {
      return res.status(404).json({ message: 'User not found' })
    }

    if (user.username.toLowerCase().startsWith(SIMULATION_USERNAME_PREFIX)) {
      return res.status(403).json({
        message: 'System simulation accounts cannot be changed here',
      })
    }

    const transaction = db.transaction(() => {
      db.prepare(
        'UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
      ).run(role, userId)

      db.prepare(
        "UPDATE sessions SET role = ? WHERE user_id = ? AND status = 'ACTIVE'"
      ).run(role, userId)

      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'USER_ROLE_CHANGED',
        'USER',
        String(userId),
        JSON.stringify({
          username: user.username,
          previousRole: user.role,
          newRole: role,
        })
      )
    })

    transaction()

    return res.json({
      user: {
        ...user,
        role,
      },
    })
  }
)

router.get(
  '/policies',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const policies = db
      .prepare(
        'SELECT id, name, min_risk_level, target_mode, priority, is_enabled, description, created_at FROM policies ORDER BY priority DESC'
      )
      .all()

    return res.json({ policies })
  }
)

router.patch(
  '/policies/:policyId/status',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const policyId = Number(req.params.policyId)
    const { isEnabled } = req.body

    if (
      !Number.isInteger(policyId) ||
      policyId < 1 ||
      typeof isEnabled !== 'boolean'
    ) {
      return res.status(400).json({
        message:
          'policyId must be a positive integer and isEnabled must be boolean',
      })
    }

    const policy = db
      .prepare('SELECT id, name, is_enabled FROM policies WHERE id = ?')
      .get(policyId)

    if (!policy) {
      return res.status(404).json({ message: 'Policy not found' })
    }

    db.prepare('UPDATE policies SET is_enabled = ? WHERE id = ?').run(
      isEnabled ? 1 : 0,
      policyId
    )

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      isEnabled ? 'POLICY_ENABLED' : 'POLICY_DISABLED',
      'POLICY',
      String(policyId),
      JSON.stringify({ name: policy.name })
    )

    return res.json({
      policy: {
        ...policy,
        is_enabled: isEnabled ? 1 : 0,
      },
    })
  }
)

router.get(
  '/assets',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const workspaceType =
      typeof req.query.workspaceType === 'string'
        ? req.query.workspaceType.trim().toUpperCase()
        : ''

    if (workspaceType && !['NORMAL', 'DECOY'].includes(workspaceType)) {
      return res.status(400).json({ message: 'Invalid workspaceType' })
    }

    const assets = workspaceType
      ? db
          .prepare(
            'SELECT id, name, type, sensitivity, workspace_type, data_reference, is_active, created_at FROM assets WHERE workspace_type = ? ORDER BY created_at DESC'
          )
          .all(workspaceType)
      : db
          .prepare(
            'SELECT id, name, type, sensitivity, workspace_type, data_reference, is_active, created_at FROM assets ORDER BY created_at DESC'
          )
          .all()

    return res.json({ assets })
  }
)

router.post(
  '/assets',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const validationError = validateAsset(req.body)

    if (validationError) {
      return res.status(400).json({ message: validationError })
    }

    const { name, type, sensitivity, workspaceType } = req.body
    const assetId = 'asset-' + crypto.randomUUID()
    const dataReference =
      'synthetic://' + workspaceType.toLowerCase() + '/' + assetId

    db.prepare(
      'INSERT INTO assets (id, name, type, sensitivity, workspace_type, data_reference) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(assetId, name.trim(), type, sensitivity, workspaceType, dataReference)

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      'SYNTHETIC_ASSET_CREATED',
      'ASSET',
      assetId,
      JSON.stringify({
        name: name.trim(),
        type,
        sensitivity,
        workspaceType,
      })
    )

    return res.status(201).json({
      asset: db
        .prepare(
          'SELECT id, name, type, sensitivity, workspace_type, data_reference, is_active, created_at FROM assets WHERE id = ?'
        )
        .get(assetId),
    })
  }
)

router.get(
  '/assets/:assetId/preview',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const assetId =
      typeof req.params.assetId === 'string' ? req.params.assetId.trim() : ''

    if (!assetId) {
      return res.status(400).json({ message: 'assetId is required' })
    }

    // Resolve by the canonical ID first. If the browser holds an older/stale ID,
    // resolve the exact same visible catalog entry by its name + workspace + type.
    const selectAsset = db.prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, is_active, created_at FROM assets WHERE id = ?'
    )
    let asset = selectAsset.get(assetId)

    if (!asset) {
      const { name, workspaceType, type } = req.query
      if (
        typeof name === 'string' &&
        typeof workspaceType === 'string' &&
        typeof type === 'string'
      ) {
        asset = db
          .prepare(
            'SELECT id, name, type, sensitivity, workspace_type, data_reference, is_active, created_at FROM assets WHERE name = ? AND workspace_type = ? AND type = ? ORDER BY is_active DESC, created_at DESC LIMIT 1'
          )
          .get(name, workspaceType.toUpperCase(), type.toUpperCase())
      }
    }

    if (!asset) {
      return res.status(404).json({
        message:
          'Synthetic asset was not found in the catalog. Refresh the Administration list and try again.',
      })
    }

    if (asset.is_active !== 1) {
      return res.status(409).json({
        message:
          'This synthetic asset is disabled. Enable it before opening the preview.',
      })
    }

    const { getAssetPreview } = require('../services/workspaceService')
    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      'ADMIN_SYNTHETIC_ASSET_PREVIEWED',
      'ASSET',
      asset.id,
      JSON.stringify({
        name: asset.name,
        workspaceType: asset.workspace_type,
        assetType: asset.type,
      })
    )

    return res.json({
      asset,
      preview: getAssetPreview(asset),
      synthetic: true,
    })
  }
)

router.patch(
  '/assets/:assetId/status',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const assetId =
      typeof req.params.assetId === 'string' ? req.params.assetId.trim() : ''
    const { isActive } = req.body

    if (!assetId || typeof isActive !== 'boolean') {
      return res.status(400).json({
        message: 'assetId is required and isActive must be boolean',
      })
    }

    const asset = db
      .prepare(
        'SELECT id, name, type, sensitivity, workspace_type, is_active FROM assets WHERE id = ?'
      )
      .get(assetId)

    if (!asset) {
      return res.status(404).json({ message: 'Synthetic asset not found' })
    }

    db.prepare('UPDATE assets SET is_active = ? WHERE id = ?').run(
      isActive ? 1 : 0,
      assetId
    )

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      isActive ? 'SYNTHETIC_ASSET_ENABLED' : 'SYNTHETIC_ASSET_DISABLED',
      'ASSET',
      assetId,
      JSON.stringify({
        name: asset.name,
        previousActive: asset.is_active,
        newActive: isActive ? 1 : 0,
      })
    )

    return res.json({
      asset: {
        ...asset,
        is_active: isActive ? 1 : 0,
      },
    })
  }
)

router.get(
  '/detection-rules',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const rules = db
      .prepare(
        'SELECT id, name, description, config_json, risk_impact, is_enabled, created_at FROM detection_rules ORDER BY id DESC'
      )
      .all()

    res.json({ rules })
  }
)

router.post(
  '/detection-rules',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const {
      name,
      description,
      eventType,
      threshold,
      windowSeconds,
      riskImpact,
      workspaceType = null,
    } = req.body

    const validationError = validateDetectionRule(req.body, EVENT_TYPES)

    if (validationError) {
      return res.status(400).json({ message: validationError })
    }

    try {
      const config = {
        mode: 'COUNT_EVENTS',
        eventType,
        threshold,
        windowSeconds,
        workspaceType,
      }

      const result = db
        .prepare(
          'INSERT INTO detection_rules (name, description, config_json, risk_impact) VALUES (?, ?, ?, ?)'
        )
        .run(
          name.trim(),
          description.trim(),
          JSON.stringify(config),
          riskImpact
        )

      const rule = db
        .prepare(
          'SELECT id, name, description, config_json, risk_impact, is_enabled, created_at FROM detection_rules WHERE id = ?'
        )
        .get(result.lastInsertRowid)

      db.prepare(
        'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        req.auth.userId,
        req.auth.sessionId,
        'DETECTION_RULE_CREATED',
        'DETECTION_RULE',
        String(rule.id),
        JSON.stringify({
          name: rule.name,
          config,
          riskImpact,
        })
      )

      return res.status(201).json({ rule })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return res
          .status(409)
          .json({ message: 'Detection rule name already exists' })
      }

      console.error(error)
      return res
        .status(500)
        .json({ message: 'Unable to create detection rule' })
    }
  }
)

router.patch(
  '/detection-rules/:ruleId/status',
  authenticateToken,
  authorizeRoles('ADMIN'),
  requireTrustedAdminSession,
  (req, res) => {
    const ruleId = Number(req.params.ruleId)
    const { isEnabled } = req.body

    if (
      !Number.isInteger(ruleId) ||
      ruleId < 1 ||
      typeof isEnabled !== 'boolean'
    ) {
      return res.status(400).json({
        message:
          'ruleId must be a positive integer and isEnabled must be boolean',
      })
    }

    const rule = db
      .prepare('SELECT id, name, is_enabled FROM detection_rules WHERE id = ?')
      .get(ruleId)

    if (!rule) {
      return res.status(404).json({ message: 'Detection rule not found' })
    }

    db.prepare('UPDATE detection_rules SET is_enabled = ? WHERE id = ?').run(
      isEnabled ? 1 : 0,
      ruleId
    )

    db.prepare(
      'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      req.auth.userId,
      req.auth.sessionId,
      isEnabled ? 'DETECTION_RULE_ENABLED' : 'DETECTION_RULE_DISABLED',
      'DETECTION_RULE',
      String(ruleId),
      JSON.stringify({ name: rule.name })
    )

    return res.json({
      rule: {
        ...rule,
        is_enabled: isEnabled ? 1 : 0,
      },
    })
  }
)

module.exports = router
