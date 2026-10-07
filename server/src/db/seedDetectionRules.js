const db = require('./database')

function seedDetectionRules() {
  const rules = [
    {
      name: 'SENSITIVE_ASSET_BURST',
      description: 'Detects five or more sensitive assets viewed within a short time window.',
      config: {
        eventType: 'ASSET_VIEW',
        minimumSensitivity: ['MEDIUM', 'HIGH', 'CRITICAL'],
        threshold: 5,
        windowSeconds: 30,
      },
      riskImpact: 25,
    },
    {
      name: 'DECOY_ASSET_INTERACTION',
      description: 'Detects interaction with an asset that belongs to the deception workspace.',
      config: {
        eventType: 'ASSET_VIEW',
        workspaceType: 'DECOY',
      },
      riskImpact: 35,
    },
  ]

  const insert = db.prepare(
    'INSERT OR IGNORE INTO detection_rules (name, description, config_json, risk_impact) VALUES (?, ?, ?, ?)'
  )

  const seed = db.transaction(() => {
    for (const rule of rules) {
      insert.run(
        rule.name,
        rule.description,
        JSON.stringify(rule.config),
        rule.riskImpact
      )
    }
  })

  seed()
}

module.exports = seedDetectionRules
