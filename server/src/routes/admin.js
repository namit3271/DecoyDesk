const express = require('express')
const authenticateToken = require('../middleware/auth')
const authorizeRoles = require('../middleware/authorize')
const db = require('../db/init')
const { EVENT_TYPES } = require('../services/eventService')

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

router.get(
  '/audit-logs',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500)

    const logs = db.prepare(
      'SELECT id, user_id, session_id, action, target_type, target_id, details_json, created_at FROM audit_logs ORDER BY id DESC LIMIT ?'
    ).all(limit)

    res.json({ logs })
  }
)

router.get(
  '/detection-rules',
  authenticateToken,
  authorizeRoles('ADMIN'),
  (req, res) => {
    const rules = db.prepare(
      'SELECT id, name, description, config_json, risk_impact, is_enabled, created_at FROM detection_rules ORDER BY id DESC'
    ).all()

    res.json({ rules })
  }
)

router.post(
  '/detection-rules',
  authenticateToken,
  authorizeRoles('ADMIN'),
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

    if (
      typeof name !== 'string' ||
      typeof description !== 'string' ||
      !EVENT_TYPES.includes(eventType) ||
      !Number.isInteger(threshold) ||
      threshold < 1 ||
      !Number.isInteger(windowSeconds) ||
      windowSeconds < 1 ||
      !Number.isInteger(riskImpact) ||
      riskImpact < 0 ||
      riskImpact > 100 ||
      (workspaceType !== null && !['NORMAL', 'DECOY'].includes(workspaceType))
    ) {
      return res.status(400).json({ message: 'Invalid detection rule configuration' })
    }

    try {
      const config = {
        mode: 'COUNT_EVENTS',
        eventType,
        threshold,
        windowSeconds,
        workspaceType,
      }

      const result = db.prepare(
        'INSERT INTO detection_rules (name, description, config_json, risk_impact) VALUES (?, ?, ?, ?)'
      ).run(
        name.trim(),
        description.trim(),
        JSON.stringify(config),
        riskImpact
      )

      const rule = db.prepare(
        'SELECT id, name, description, config_json, risk_impact, is_enabled, created_at FROM detection_rules WHERE id = ?'
      ).get(result.lastInsertRowid)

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
        return res.status(409).json({ message: 'Detection rule name already exists' })
      }

      console.error(error)
      return res.status(500).json({ message: 'Unable to create detection rule' })
    }
  }
)

module.exports = router
