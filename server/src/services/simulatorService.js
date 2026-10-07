const db = require('../db/init')
const { recordEvent } = require('./eventService')

function runScenario(sessionId, scenario) {
  if (scenario === 'SUSPICIOUS_BURST') {
    const assets = db.prepare(
      "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM','HIGH','CRITICAL') ORDER BY id LIMIT 5"
    ).all()

    const results = assets.map((asset) =>
      recordEvent({
        sessionId,
        eventType: 'ASSET_VIEW',
        action: 'SIMULATED_VIEW_ASSET',
        assetId: asset.id,
        source: 'scenario-simulator',
        details: {
          scenario,
          simulated: true,
        },
      })
    )

    return {
      scenario,
      steps: results,
    }
  }

  if (scenario === 'DECOY_INTERACTION') {
    const session = db.prepare(
      "SELECT mode FROM sessions WHERE id = ? AND status = 'ACTIVE'"
    ).get(sessionId)

    if (!session || session.mode !== 'DECEPTION') {
      throw new Error('DECOY_SCENARIO_REQUIRES_DECEPTION_MODE')
    }

    const asset = db.prepare(
      "SELECT id FROM assets WHERE workspace_type = 'DECOY' AND is_active = 1 ORDER BY id LIMIT 1"
    ).get()

    if (!asset) {
      throw new Error('NO_DECOY_ASSET_AVAILABLE')
    }

    return {
      scenario,
      steps: [
        recordEvent({
          sessionId,
          eventType: 'ASSET_VIEW',
          action: 'SIMULATED_DECOY_INTERACTION',
          assetId: asset.id,
          source: 'scenario-simulator',
          details: {
            scenario,
            simulated: true,
          },
        }),
      ],
    }
  }

  throw new Error('Unsupported scenario')
}

module.exports = {
  runScenario,
}
