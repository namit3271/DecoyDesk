const crypto = require('crypto')
const db = require('../db/init')
const { createUser, createSession } = require('./authService')
const { recordEvent } = require('./eventService')

const SIMULATION_USERNAME_PREFIX = 'decoydesk-simulation-'

async function getSimulationSession(adminUserId, adminSessionId, request) {
  const admin = db
    .prepare(
      "SELECT id, role FROM users WHERE id = ? AND role = 'ADMIN' AND is_active = 1"
    )
    .get(adminUserId)

  if (!admin) throw new Error('ADMIN_ACCOUNT_NOT_AVAILABLE')

  const username = SIMULATION_USERNAME_PREFIX + adminUserId
  let user = db
    .prepare(
      'SELECT id, username, role, is_active FROM users WHERE username = ?'
    )
    .get(username)

  if (!user) {
    try {
      await createUser({
        username,
        password: crypto.randomBytes(32).toString('hex'),
        role: 'USER',
      })
    } catch (error) {
      if (error.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw error
    }

    user = db
      .prepare(
        'SELECT id, username, role, is_active FROM users WHERE username = ?'
      )
      .get(username)
  }

  if (!user || user.role !== 'USER' || user.is_active !== 1) {
    throw new Error('SIMULATION_ACCOUNT_NOT_AVAILABLE')
  }

  db.prepare(
    "UPDATE sessions SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE user_id = ? AND is_simulation = 1 AND status = 'ACTIVE'"
  ).run(user.id)

  const simulationRequest = {
    ip: request?.ip || '127.0.0.1',
    get(name) {
      return name.toLowerCase() === 'user-agent'
        ? 'DecoyDesk Controlled Simulation/1.0'
        : null
    },
  }

  const session = createSession(user, simulationRequest, {
    isSimulation: true,
  })

  db.prepare(
    'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    adminUserId,
    adminSessionId,
    'SIMULATION_SESSION_CREATED',
    'SESSION',
    session.id,
    JSON.stringify({
      simulationUserId: user.id,
      simulationSessionId: session.id,
      purpose: 'CONTROLLED_SCENARIO',
    })
  )

  return {
    ...session,
    username: 'DecoyDesk Simulation',
  }
}

function recordScenarioEvents(sessionId, scenario, actions) {
  return actions.map((action) =>
    recordEvent({
      sessionId,
      eventType: action.eventType || 'USER_ACTION',
      action: action.action,
      assetId: action.assetId || null,
      source: 'scenario-simulator',
      details: {
        scenario,
        simulated: true,
        safeSimulation: true,
      },
    })
  )
}

const EXPECTED_DETECTION_BY_SCENARIO = {
  NORMAL_ACTIVITY: null,
  SUSPICIOUS_BURST: 'SENSITIVE_ASSET_BURST',
  CREDENTIAL_ABUSE: 'CREDENTIAL_ACCESS_BURST',
  PRIVILEGE_ABUSE: 'PRIVILEGE_ABUSE_ATTEMPT',
  DECOY_INTERACTION: 'DECOY_ASSET_INTERACTION',
}

function completeScenario(
  sessionId,
  scenario,
  adminUserId,
  adminSessionId,
  steps
) {
  const finalSession = db
    .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
    .get(sessionId)
  const detections = steps.flatMap((step) => step.detections || [])
  const riskUpdates = steps.flatMap((step) => step.riskUpdates || [])
  const expectedRule = EXPECTED_DETECTION_BY_SCENARIO[scenario]
  const actualRules = Array.from(
    new Set(detections.map((item) => item.rule_name))
  )
  const detectionPassed = expectedRule
    ? actualRules.includes(expectedRule)
    : actualRules.length === 0
  const riskPassed = expectedRule
    ? riskUpdates.length > 0
    : riskUpdates.length === 0
  const { evaluatePolicy } = require('./policyService')
  const policy = evaluatePolicy({
    risk_level: finalSession.risk_level,
    mode: finalSession.mode,
  })
  const expectedMode = policy.targetMode || finalSession.mode
  const policyPassed = finalSession.mode === expectedMode

  const detectionIds = detections.map((item) => item.id)
  const alerts = detectionIds.length
    ? db
        .prepare(
          'SELECT id, detection_id FROM alerts WHERE detection_id IN (' +
            detectionIds.map(() => '?').join(',') +
            ')'
        )
        .all(...detectionIds)
    : []
  const alertPassed = expectedRule
    ? alerts.some((alert) => detectionIds.includes(alert.detection_id))
    : alerts.length === 0

  const eventIds = steps.map((step) => step.event?.id).filter(Boolean)
  const evidenceRows = eventIds.length
    ? db
        .prepare(
          'SELECT id, details_json FROM events WHERE id IN (' +
            eventIds.map(() => '?').join(',') +
            ')'
        )
        .all(...eventIds)
    : []
  const evidencePassed =
    evidenceRows.length === steps.length &&
    evidenceRows.every((event) => {
      try {
        const details = JSON.parse(event.details_json || '{}')
        return details.simulated === true && details.safeSimulation === true
      } catch {
        return false
      }
    })

  const metrics = {
    detection: {
      passed: detectionPassed,
      points: detectionPassed ? 30 : 0,
      maxPoints: 30,
      expected: expectedRule || 'No detection',
      actual: actualRules,
    },
    risk: {
      passed: riskPassed,
      points: riskPassed ? 20 : 0,
      maxPoints: 20,
      expected: expectedRule ? 'Risk assessment created' : 'No risk increase',
      actual: riskUpdates.length,
    },
    policy: {
      passed: policyPassed,
      points: policyPassed ? 25 : 0,
      maxPoints: 25,
      expected: expectedMode,
      actual: finalSession.mode,
    },
    alert: {
      passed: alertPassed,
      points: alertPassed ? 15 : 0,
      maxPoints: 15,
      expected: expectedRule ? 'Alert linked to detection' : 'No alert',
      actual: alerts.length,
    },
    evidence: {
      passed: evidencePassed,
      points: evidencePassed ? 10 : 0,
      maxPoints: 10,
      expected: steps.length + ' safe synthetic events',
      actual: evidenceRows.length,
    },
  }
  const score = Object.values(metrics).reduce(
    (sum, item) => sum + item.points,
    0
  )
  const scorecard = {
    scenario,
    sessionId,
    score,
    maxScore: 100,
    result: score === 100 ? 'PASS' : 'REVIEW_REQUIRED',
    metrics,
    finalState: {
      riskScore: finalSession.risk_score,
      riskLevel: finalSession.risk_level,
      mode: finalSession.mode,
    },
    note: 'This score measures scenario detection and response consistency. It is not a grade of human analyst skill or proof of real-world detection coverage.',
  }

  db.prepare(
    'INSERT INTO audit_logs (user_id, session_id, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    adminUserId,
    adminSessionId,
    'SIMULATION_SCENARIO_SCORECARD',
    'SIMULATION_SESSION',
    sessionId,
    JSON.stringify(scorecard)
  )

  return {
    scenario,
    sessionId,
    simulated: true,
    steps,
    scorecard,
  }
}

function getSimulationScorecards(sessionId, adminUserId) {
  const ownedSession = db
    .prepare(
      "SELECT s.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.role = 'USER' AND s.is_simulation = 1 AND u.username = ?"
    )
    .get(sessionId, SIMULATION_USERNAME_PREFIX + adminUserId)

  if (!ownedSession) return null

  return db
    .prepare(
      "SELECT id, details_json, created_at FROM audit_logs WHERE user_id = ? AND action = 'SIMULATION_SCENARIO_SCORECARD' AND target_type = 'SIMULATION_SESSION' AND target_id = ? ORDER BY id DESC LIMIT 50"
    )
    .all(adminUserId, sessionId)
    .map((row) => {
      try {
        return {
          ...JSON.parse(row.details_json || '{}'),
          auditId: row.id,
          createdAt: row.created_at,
        }
      } catch {
        return {
          auditId: row.id,
          createdAt: row.created_at,
          result: 'INVALID_SCORECARD',
        }
      }
    })
}

function runScenario(sessionId, scenario, adminUserId, adminSessionId) {
  const session = db
    .prepare(
      "SELECT s.id, s.mode FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.role = 'USER' AND s.is_simulation = 1 AND s.status = 'ACTIVE' AND u.username = ?"
    )
    .get(sessionId, SIMULATION_USERNAME_PREFIX + adminUserId)

  if (!session) throw new Error('SIMULATION_SESSION_NOT_FOUND')

  if (scenario === 'NORMAL_ACTIVITY') {
    const assets = db
      .prepare(
        "SELECT id FROM assets WHERE workspace_type = 'NORMAL' ORDER BY id LIMIT 2"
      )
      .all()

    const results = recordScenarioEvents(
      sessionId,
      scenario,
      assets.map((asset) => ({
        eventType: 'ASSET_VIEW',
        action: 'SIMULATED_NORMAL_VIEW',
        assetId: asset.id,
      }))
    )

    return completeScenario(
      sessionId,
      scenario,
      adminUserId,
      adminSessionId,
      results
    )
  }

  if (scenario === 'SUSPICIOUS_BURST') {
    const assets = db
      .prepare(
        "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM','HIGH','CRITICAL') ORDER BY id LIMIT 5"
      )
      .all()

    if (assets.length < 5) {
      throw new Error('INSUFFICIENT_SENSITIVE_ASSETS')
    }

    const results = recordScenarioEvents(
      sessionId,
      scenario,
      assets.map((asset) => ({
        eventType: 'ASSET_VIEW',
        action: 'SIMULATED_VIEW_ASSET',
        assetId: asset.id,
      }))
    )

    return completeScenario(
      sessionId,
      scenario,
      adminUserId,
      adminSessionId,
      results
    )
  }

  if (scenario === 'CREDENTIAL_ABUSE') {
    const results = recordScenarioEvents(sessionId, scenario, [
      { action: 'SIMULATED_CREDENTIAL_ACCESS' },
      { action: 'SIMULATED_CREDENTIAL_ACCESS' },
    ])

    return completeScenario(
      sessionId,
      scenario,
      adminUserId,
      adminSessionId,
      results
    )
  }

  if (scenario === 'PRIVILEGE_ABUSE') {
    const results = recordScenarioEvents(sessionId, scenario, [
      { action: 'SIMULATED_PRIVILEGE_ACTION' },
      { action: 'SIMULATED_PRIVILEGE_ACTION' },
    ])

    return completeScenario(
      sessionId,
      scenario,
      adminUserId,
      adminSessionId,
      results
    )
  }

  if (scenario === 'DECOY_INTERACTION') {
    if (session.mode !== 'DECEPTION') {
      throw new Error('DECOY_SCENARIO_REQUIRES_DECEPTION_MODE')
    }

    const asset = db
      .prepare(
        "SELECT id FROM assets WHERE workspace_type = 'DECOY' AND is_active = 1 ORDER BY id LIMIT 1"
      )
      .get()

    if (!asset) {
      throw new Error('NO_DECOY_ASSET_AVAILABLE')
    }

    const results = recordScenarioEvents(sessionId, scenario, [
      {
        eventType: 'ASSET_VIEW',
        action: 'SIMULATED_DECOY_INTERACTION',
        assetId: asset.id,
      },
    ])
    return completeScenario(
      sessionId,
      scenario,
      adminUserId,
      adminSessionId,
      results
    )
  }

  throw new Error('Unsupported scenario')
}

module.exports = {
  getSimulationSession,
  runScenario,
  getSimulationScorecards,
  SIMULATION_USERNAME_PREFIX,
}
