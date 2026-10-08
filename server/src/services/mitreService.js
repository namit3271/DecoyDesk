const db = require('../db/init')

const mappings = [
  {
    techniqueId: 'T1078',
    techniqueName: 'Valid Accounts',
    tactic: 'Initial Access',
    behavior: 'Successful authenticated session using an existing account.',
    trigger: 'LOGIN_SUCCESS audit event',
  },
  {
    techniqueId: 'T1083',
    techniqueName: 'File and Directory Discovery',
    tactic: 'Discovery',
    behavior:
      'Enumerating synthetic workspace resources to understand available files.',
    trigger: 'ASSET_VIEW activity in the workspace',
  },
  {
    techniqueId: 'T1005',
    techniqueName: 'Data from Local System',
    tactic: 'Collection',
    behavior:
      'Repeated access to sensitive, local-looking synthetic resources.',
    trigger: 'Sensitive asset access burst detection',
  },
  {
    techniqueId: 'T1552.001',
    techniqueName: 'Credentials In Files',
    tactic: 'Credential Access',
    behavior: 'Access to the synthetic Credentials.txt deception asset.',
    trigger: 'Credentials.txt viewed inside the controlled simulation',
  },
]

function getMitreMapping(sessionId) {
  const loginObserved = Boolean(
    db
      .prepare(
        "SELECT id FROM audit_logs WHERE session_id = ? AND action = 'LOGIN_SUCCESS' LIMIT 1"
      )
      .get(sessionId)
  )

  const assetViewCount = db
    .prepare(
      "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_VIEW'"
    )
    .get(sessionId).count

  const sensitiveDetection = Boolean(
    db
      .prepare(
        "SELECT id FROM detections WHERE session_id = ? AND rule_name = 'SENSITIVE_ASSET_BURST' LIMIT 1"
      )
      .get(sessionId)
  )

  const credentialsObserved = Boolean(
    db
      .prepare(
        "SELECT e.id FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_VIEW' AND a.name = 'Credentials.txt' LIMIT 1"
      )
      .get(sessionId)
  )

  const observed = {
    T1078: loginObserved,
    T1083: assetViewCount > 0,
    T1005: sensitiveDetection,
    'T1552.001': credentialsObserved,
  }

  return mappings.map((mapping) => ({
    ...mapping,
    observed: observed[mapping.techniqueId] || false,
    simulationOnly: true,
    note: 'Mapped as an educational analogue; DecoyDesk does not execute the real ATT&CK technique.',
  }))
}

module.exports = {
  getMitreMapping,
}
