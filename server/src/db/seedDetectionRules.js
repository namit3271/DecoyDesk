const db = require('./database')

function seedDetectionRules() {
  const rules = [
    {
      name: 'SUCCESSFUL_LOGIN_AFTER_IP_SPRAY',
      description:
        'Detects a successful login from a source IP after repeated failed attempts across multiple usernames.',
      config: {
        mode: 'LOGIN_CORRELATION',
        windowMinutes: 15,
        minimumFailures: 5,
        minimumDistinctUsernames: 3,
      },
      riskImpact: 60,
    },
    {
      name: 'SENSITIVE_ASSET_BURST',
      description:
        'Detects five or more sensitive assets viewed within a short time window.',
      config: {
        mode: 'SPECIAL',
        eventType: 'ASSET_VIEW',
        minimumSensitivity: ['MEDIUM', 'HIGH', 'CRITICAL'],
        threshold: 5,
        windowSeconds: 30,
      },
      riskImpact: 55,
    },
    {
      name: 'DECOY_ASSET_INTERACTION',
      description:
        'Detects interaction with an asset that belongs to the deception workspace.',
      config: {
        mode: 'SPECIAL',
        eventType: 'ASSET_VIEW',
        workspaceType: 'DECOY',
        threshold: 1,
        windowSeconds: 30,
      },
      riskImpact: 35,
    },
    {
      name: 'CREDENTIAL_ACCESS_BURST',
      description:
        'Detects repeated simulated attempts to access credential material.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'USER_ACTION',
        action: 'SIMULATED_CREDENTIAL_ACCESS',
        threshold: 2,
        windowSeconds: 60,
      },
      riskImpact: 25,
    },
    {
      name: 'PRIVILEGE_ABUSE_ATTEMPT',
      description:
        'Detects repeated simulated privileged-action attempts without changing real privileges.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'USER_ACTION',
        action: 'SIMULATED_PRIVILEGE_ACTION',
        threshold: 2,
        windowSeconds: 60,
      },
      riskImpact: 30,
    },
    {
      name: 'RAPID_ASSET_SEARCH',
      description: 'Detects repeated asset searches over a short time window.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'ASSET_SEARCH',
        action: 'SEARCH_ASSETS',
        threshold: 4,
        windowSeconds: 30,
      },
      riskImpact: 15,
    },
    {
      name: 'SENSITIVE_ASSET_DOWNLOAD',
      description:
        'Detects download activity against high-value synthetic assets.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'ASSET_DOWNLOAD',
        sensitivities: ['HIGH', 'CRITICAL'],
        threshold: 1,
        windowSeconds: 60,
      },
      riskImpact: 25,
    },
    {
      name: 'DOWNLOAD_BURST',
      description:
        'Detects downloads of multiple distinct files within a short time window.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'ASSET_DOWNLOAD',
        action: 'DOWNLOAD_ASSET',
        distinctAssets: true,
        threshold: 3,
        windowSeconds: 60,
      },
      riskImpact: 35,
    },
    {
      name: 'DECOY_DOWNLOAD',
      description: 'Detects downloading a file from the deception workspace.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'ASSET_DOWNLOAD',
        action: 'DOWNLOAD_ASSET',
        workspaceType: 'DECOY',
        threshold: 1,
        windowSeconds: 60,
      },
      riskImpact: 40,
    },
    {
      name: 'VIEW_THEN_DOWNLOAD',
      description:
        'Detects downloading a file after it was viewed in the same session.',
      config: {
        mode: 'VIEW_THEN_DOWNLOAD',
        windowSeconds: 120,
      },
      riskImpact: 20,
    },
    {
      name: 'EXFILTRATION_PATTERN',
      description:
        'Correlates views of multiple files with downloads of multiple high-sensitivity files.',
      config: {
        mode: 'EXFILTRATION_PATTERN',
        minDistinctDownloads: 2,
        minDistinctViews: 2,
        windowSeconds: 120,
      },
      riskImpact: 40,
    },
    {
      name: 'DECOY_PORTAL_INTERACTION',
      description: 'Detects interaction with the synthetic deception portal.',
      config: {
        mode: 'COUNT_EVENTS',
        eventType: 'USER_ACTION',
        action: 'DECOY_PORTAL_INTERACTION',
        threshold: 1,
        windowSeconds: 60,
      },
      riskImpact: 20,
    },
  ]

  const insert = db.prepare(
    'INSERT INTO detection_rules (name, description, config_json, risk_impact) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET description = excluded.description, config_json = excluded.config_json, risk_impact = excluded.risk_impact, is_enabled = 1'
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
