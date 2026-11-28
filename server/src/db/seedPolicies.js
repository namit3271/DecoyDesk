const db = require('./database')

function seedPolicies() {
  const policies = [
    {
      name: 'NORMAL_LOW_RISK',
      minRiskLevel: 'LOW',
      targetMode: 'NORMAL',
      priority: 10,
      description: 'Keep low-risk sessions in the normal workspace.',
    },
    {
      name: 'MONITOR_MEDIUM_RISK',
      minRiskLevel: 'MEDIUM',
      targetMode: 'MONITORED',
      priority: 20,
      description:
        'Keep medium-risk sessions operational with enhanced monitoring while restricting sensitive and burst downloads.',
    },
    {
      name: 'DECEPTION_HIGH_RISK',
      minRiskLevel: 'HIGH',
      targetMode: 'DECEPTION',
      priority: 30,
      description:
        'Move high-risk sessions into the controlled deception workspace.',
    },
    {
      name: 'DECEPTION_CRITICAL_RISK',
      minRiskLevel: 'CRITICAL',
      targetMode: 'DECEPTION',
      priority: 40,
      description:
        'Keep critical-risk sessions inside the controlled deception workspace.',
    },
  ]

  db.prepare(
    "UPDATE policies SET is_enabled = 0 WHERE name = 'DECEPTION_MEDIUM_RISK'"
  ).run()

  const insert = db.prepare(
    'INSERT INTO policies (name, min_risk_level, target_mode, priority, description) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET min_risk_level = excluded.min_risk_level, target_mode = excluded.target_mode, priority = excluded.priority, description = excluded.description, is_enabled = 1'
  )

  const seed = db.transaction(() => {
    for (const policy of policies) {
      insert.run(
        policy.name,
        policy.minRiskLevel,
        policy.targetMode,
        policy.priority,
        policy.description
      )
    }
  })

  seed()
}

module.exports = seedPolicies
