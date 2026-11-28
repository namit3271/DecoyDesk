const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(baseUrl, username, password) {
  const response = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (response.status !== 200) throw new Error('LOGIN_HTTP_' + response.status)
  return response.json()
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'wow_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ADMIN',
    })

    const loginData = await login(baseUrl, user.username, password)
    const headers = { authorization: 'Bearer ' + loginData.token }

    const simulationSessionResponse = await fetch(
      baseUrl + '/api/simulator/session',
      { method: 'POST', headers }
    )
    if (simulationSessionResponse.status !== 201) {
      throw new Error('SIMULATION_SESSION_HTTP_' + simulationSessionResponse.status)
    }
    const simulationSessionData = await simulationSessionResponse.json()
    const simulationSession = simulationSessionData.session
    if (!simulationSession || simulationSession.is_simulation !== 1) {
      throw new Error('SIMULATION_SESSION_INVALID')
    }

    const scenario = await fetch(baseUrl + '/api/simulator/run', {
      method: 'POST',
      headers: {
        ...headers,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        scenario: 'SUSPICIOUS_BURST',
        sessionId: simulationSession.id,
      }),
    })

    if (scenario.status !== 201) {
      throw new Error('SIMULATOR_HTTP_' + scenario.status)
    }

    const investigation = await fetch(
      baseUrl + '/api/investigation?search=suspicious&sessionId=' + encodeURIComponent(simulationSession.id),
      { headers }
    )

    if (investigation.status !== 200) {
      throw new Error('INVESTIGATION_HTTP_' + investigation.status)
    }

    const investigationData = await investigation.json()

    if (
      !Array.isArray(investigationData.events) ||
      !Array.isArray(investigationData.detections) ||
      !Array.isArray(investigationData.riskTimeline)
    ) {
      throw new Error('INVESTIGATION_SHAPE_INVALID')
    }

    const report = await fetch(
      baseUrl + '/api/reports/incident?sessionId=' + encodeURIComponent(simulationSession.id),
      { headers }
    )
    if (report.status !== 200) throw new Error('REPORT_HTTP_' + report.status)

    const reportData = await report.json()

    if (!reportData.summary || !Array.isArray(reportData.events)) {
      throw new Error('REPORT_SHAPE_INVALID')
    }

    // A suspicious session is intentionally not trusted for administration.
    const trustedLogin = await login(baseUrl, user.username, password)
    const trustedHeaders = {
      authorization: 'Bearer ' + trustedLogin.token,
    }

    const ruleResponse = await fetch(
      baseUrl + '/api/admin/detection-rules',
      { headers: trustedHeaders }
    )
    if (ruleResponse.status !== 200) {
      throw new Error('RULE_LIST_HTTP_' + ruleResponse.status)
    }

    const createRule = await fetch(baseUrl + '/api/admin/detection-rules', {
      method: 'POST',
      headers: {
        ...trustedHeaders,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'WOW_TEST_' + Date.now(),
        description: 'Temporary count rule created by smoke test.',
        eventType: 'USER_ACTION',
        threshold: 3,
        windowSeconds: 60,
        riskImpact: 10,
        workspaceType: null,
      }),
    })

    if (createRule.status !== 201) {
      throw new Error('RULE_CREATE_HTTP_' + createRule.status)
    }

    const auditResponse = await fetch(
      baseUrl + '/api/admin/audit-logs?limit=20',
      { headers: trustedHeaders }
    )

    if (auditResponse.status !== 200) {
      throw new Error('AUDIT_HTTP_' + auditResponse.status)
    }

    const auditData = await auditResponse.json()

    if (!auditData.logs.some((log) => log.action === 'DETECTION_RULE_CREATED')) {
      throw new Error('RULE_AUDIT_MISSING')
    }

    console.log('WOW_SMOKE=PASS')
  } finally {
    if (user) {
      db.prepare('DELETE FROM users WHERE username = ?').run('decoydesk-simulation-' + user.id)
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
