const db = require('../db/init')
const { recordEvent } = require('./eventService')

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

function runScenario(sessionId, scenario) {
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

    return { scenario, steps: results }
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

    return { scenario, steps: results }
  }

  if (scenario === 'CREDENTIAL_ABUSE') {
    const results = recordScenarioEvents(sessionId, scenario, [
      { action: 'SIMULATED_CREDENTIAL_ACCESS' },
      { action: 'SIMULATED_CREDENTIAL_ACCESS' },
    ])

    return { scenario, steps: results }
  }

  if (scenario === 'PRIVILEGE_ABUSE') {
    const results = recordScenarioEvents(sessionId, scenario, [
      { action: 'SIMULATED_PRIVILEGE_ACTION' },
      { action: 'SIMULATED_PRIVILEGE_ACTION' },
    ])

    return { scenario, steps: results }
  }

  if (scenario === 'DECOY_INTERACTION') {
    const session = db
      .prepare("SELECT mode FROM sessions WHERE id = ? AND status = 'ACTIVE'")
      .get(sessionId)

    if (!session || session.mode !== 'DECEPTION') {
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

    return {
      scenario,
      steps: recordScenarioEvents(sessionId, scenario, [
        {
          eventType: 'ASSET_VIEW',
          action: 'SIMULATED_DECOY_INTERACTION',
          assetId: asset.id,
        },
      ]),
    }
  }

  throw new Error('Unsupported scenario')
}

module.exports = {
  runScenario,
}
