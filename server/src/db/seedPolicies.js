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
      description: 'Keep medium-risk sessions active with enhanced monitoring.',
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

  const insert = db.prepare(
    'INSERT OR IGNORE INTO policies (name, min_risk_level, target_mode, priority, description) VALUES (?, ?, ?, ?, ?)'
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
