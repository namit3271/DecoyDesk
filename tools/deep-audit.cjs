process.env.NODE_ENV = 'test'

const crypto = require('crypto')
const request = require('../server/node_modules/supertest')
const app = require('../server/src/app')
const db = require('../server/src/db/init')
const { createUser } = require('../server/src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function expectStatus(promise, status, label) {
  const response = await promise
  assert(response.status === status, label + ' expected ' + status + ', received ' + response.status)
  return response
}

async function login(username, password) {
  return expectStatus(
    request(app).post('/api/auth/login').send({ username, password }),
    200,
    'Login'
  )
}

async function main() {
  const password = 'Audit_' + crypto.randomBytes(12).toString('hex')
  const users = {}

  for (const role of ['USER', 'ADMIN']) {
    users[role] = await createUser({
      username: unique('audit_' + role.toLowerCase()),
      password,
      role,
    })
  }

  // Keep the SOC investigator's admin identity separate from the admin account
  // used to exercise risky actions; both are ADMIN in this two-role product.
  users.INVESTIGATOR = await createUser({
    username: unique('audit_investigator'),
    password,
    role: 'ADMIN',
  })

  users.SECONDARY = await createUser({
    username: unique('audit_secondary'),
    password,
    role: 'USER',
  })

  const tokens = {}
  const sessions = {}

  try {
    console.log('=== DECOYDESK DEEP AUDIT ===')

    // Initial-risk context: three failed attempts should influence the next session.
    for (let index = 0; index < 3; index += 1) {
      await expectStatus(
        request(app)
          .post('/api/auth/login')
          .send({
            username: users.USER.username,
            password: 'WrongPass_' + index,
          }),
        401,
        'Failed login ' + index
      )
    }

    for (const role of ['USER', 'ADMIN', 'INVESTIGATOR', 'SECONDARY']) {
      const response = await login(
        role === 'SECONDARY' ? users.SECONDARY.username : users[role].username,
        password
      )
      tokens[role] = response.body.token
      sessions[role] = response.body.session
    }

    const initialUserSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(sessions.USER.id)

    assert(initialUserSession.risk_level === 'MEDIUM', 'Initial failed-login risk should be MEDIUM')
    assert(initialUserSession.mode === 'MONITORED', 'Initial MEDIUM risk should select MONITORED policy')
    console.log('AUTH_INITIAL_RISK=PASS')

    const userAuth = { Authorization: 'Bearer ' + tokens.USER }
    // Monitoring/investigation module is ADMIN-only; use its own clean session.
    const analystAuth = { Authorization: 'Bearer ' + tokens.INVESTIGATOR }
    let adminAuth = { Authorization: 'Bearer ' + tokens.ADMIN }

    // USER workflow: workspace-only presentation and stealth.
    const userMe = await expectStatus(
      request(app).get('/api/auth/me').set(userAuth),
      200,
      'USER /me'
    )
    assert(userMe.body.user.role === 'USER', 'USER role mismatch')

    const workspaceOpen = await expectStatus(
      request(app).post('/api/workspace/open').set(userAuth),
      201,
      'Workspace open'
    )
    assert(workspaceOpen.body.workspace?.title === 'My Workspace', 'USER workspace title mismatch')
    assert(!workspaceOpen.body.event, 'USER workspace-open response leaked event telemetry')
    assert(!workspaceOpen.body.pipeline, 'USER workspace-open response leaked pipeline telemetry')

    const workspace = await expectStatus(
      request(app).get('/api/workspace').set(userAuth),
      200,
      'USER workspace'
    )
    assert(workspace.body.title === 'My Workspace', 'USER workspace contract invalid')
    assert(workspace.body.assets.length >= 6, 'Expected seeded workspace assets')

    for (const asset of workspace.body.assets) {
      assert(!Object.prototype.hasOwnProperty.call(asset, 'sensitivity'), 'USER saw asset sensitivity')
      assert(!Object.prototype.hasOwnProperty.call(asset, 'workspace_type'), 'USER saw workspace type')
      assert(!Object.prototype.hasOwnProperty.call(asset, 'data_reference'), 'USER saw internal data reference')
    }

    const searchable = await expectStatus(
      request(app)
        .post('/api/workspace/search')
        .set(userAuth)
        .send({ query: 'Payroll' }),
      200,
      'Workspace search'
    )
    assert(searchable.body.resultCount >= 1, 'Workspace search should find Payroll.xlsx')
    assert(searchable.body.assets.every((asset) => !asset.sensitivity), 'USER search leaked sensitivity')

    const firstAsset = workspace.body.assets[0]
    const assetView = await expectStatus(
      request(app)
        .post('/api/workspace/assets/' + firstAsset.id + '/open')
        .set(userAuth),
      201,
      'Asset open'
    )
    assert(assetView.body.preview && assetView.body.preview.format, 'Asset preview was not returned')
    assert(!assetView.body.event, 'USER asset-open response leaked event telemetry')
    assert(!assetView.body.pipeline, 'USER asset-open response leaked pipeline telemetry')
    const previewText = JSON.stringify(assetView.body.preview)
    assert(
      !/DECOY|TRAP|SYNTHETIC|MONITORED|SIMULATED/i.test(previewText),
      'USER preview leaked deception/tracking markers'
    )

    const download = await expectStatus(
      request(app)
        .post('/api/workspace/assets/' + firstAsset.id + '/download')
        .set(userAuth),
      201,
      'Asset download'
    )
    assert(download.body.download.completed === true, 'USER download did not complete')
    assert(!download.body.event, 'USER download response leaked event telemetry')
    assert(!download.body.pipeline, 'USER download response leaked pipeline telemetry')

    console.log('USER_WORKSPACE_OPEN_SEARCH_PREVIEW_DOWNLOAD=PASS')

    // Prove the target USER session creates detection evidence when it actually
    // performs the suspicious behaviour that the later investigation asserts.
    const suspiciousAssetNames = [
      'API_Configuration.txt',
      'Credentials.txt',
      'Backup_Documents.zip',
      'Backup_Manifest.zip',
      'Financial_Report.pdf',
    ]

    for (const name of suspiciousAssetNames) {
      const asset = workspace.body.assets.find((item) => item.name === name)
      assert(asset, 'Suspicious test asset missing: ' + name)

      await expectStatus(
        request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(userAuth),
        201,
        'Suspicious USER asset open: ' + name
      )
    }

    const userDetectionCount = db
      .prepare('SELECT COUNT(*) AS count FROM detections WHERE session_id = ?')
      .get(sessions.USER.id).count
    assert(userDetectionCount > 0, 'Suspicious USER activity should create detection evidence')
    console.log('USER_SUSPICIOUS_BURST_DETECTION=PASS')

    // USER role isolation.
    const protectedGetEndpoints = [
      '/api/dashboard',
      '/api/risk',
      '/api/policy',
      '/api/detections',
      '/api/alerts',
      '/api/events',
      '/api/analyst/sessions',
      '/api/investigation',
      '/api/replay',
      '/api/mitre',
      '/api/reports/incident',
      '/api/admin/users',
    ]

    for (const endpoint of protectedGetEndpoints) {
      const response = await request(app).get(endpoint).set(userAuth)
      assert(response.status === 403, 'USER must receive 403 from ' + endpoint)
    }

    const simulatorResponse = await request(app)
      .post('/api/simulator/run')
      .set(userAuth)
      .send({ scenario: 'NORMAL_ACTIVITY' })

    assert(simulatorResponse.status === 403, 'USER must receive 403 from simulator')
    console.log('USER_RBAC=PASS')

    // Trigger the security pipeline using the privileged ADMIN session.
    const sensitiveAssets = db
      .prepare(
        "SELECT id, name, type, sensitivity FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY id LIMIT 5"
      )
      .all()

    assert(sensitiveAssets.length === 5, 'Need five sensitive assets for burst test')

    for (const asset of sensitiveAssets) {
      await expectStatus(
        request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(adminAuth),
        201,
        'Sensitive asset open'
      )
    }

    const analystPostBurst = await expectStatus(
      request(app).get('/api/dashboard').set(adminAuth),
      200,
      'ADMIN post-burst dashboard'
    )
    assert(
      analystPostBurst.body.session.risk_level === 'HIGH',
      'Sensitive burst should push the analyst test session to HIGH'
    )
    assert(
      analystPostBurst.body.session.mode === 'DECEPTION',
      'HIGH risk must activate DECEPTION mode'
    )

    const decoyWorkspace = await expectStatus(
      request(app).get('/api/workspace').set(adminAuth),
      200,
      'Decoy workspace'
    )
    assert(decoyWorkspace.body.workspaceType === 'DECOY', 'Workspace did not switch to DECOY')

    const decoyAsset = decoyWorkspace.body.assets[0]
    const decoyOpen = await expectStatus(
      request(app)
        .post('/api/workspace/assets/' + decoyAsset.id + '/open')
        .set(adminAuth),
      201,
      'Decoy asset open'
    )
    assert(
      decoyOpen.body.event.event_type === 'ASSET_VIEW',
      'Decoy asset view event missing'
    )
    assert(
      Array.isArray(decoyOpen.body.pipeline?.detections),
      'Asset-open pipeline details missing'
    )

    const decoyDownload = await expectStatus(
      request(app)
        .post('/api/workspace/assets/' + decoyAsset.id + '/download')
        .set(adminAuth),
      201,
      'Decoy asset download'
    )
    assert(decoyDownload.body.download.synthetic === true, 'Download must be synthetic')
    assert(decoyDownload.body.event.event_type === 'ASSET_DOWNLOAD', 'Download event missing')

    const portal = await expectStatus(
      request(app)
        .post('/api/workspace/decoy-portal/interact')
        .set(adminAuth),
      201,
      'Decoy portal interaction'
    )
    assert(portal.body.event.event_type === 'USER_ACTION', 'Decoy portal event missing')
    assert(portal.body.event.action === 'DECOY_PORTAL_INTERACTION', 'Decoy portal action missing')

    const analystAlerts = await expectStatus(
      request(app).get('/api/alerts').set(adminAuth),
      200,
      'ADMIN alerts'
    )
    assert(analystAlerts.body.alerts.length > 0, 'Burst/decoy flow should create an alert')

    console.log('DETECTION_RISK_POLICY_DECEPTION_ALERT=PASS')

    // Re-authenticate the administrator before governance operations.
    // The previous admin session is intentionally HIGH/DECEPTION and must not retain control-plane access.
    const trustedAdminLogin = await login(users.ADMIN.username, password)
    adminAuth = { Authorization: 'Bearer ' + trustedAdminLogin.body.token }
    const trustedAdminSessionId = trustedAdminLogin.body.session.id
    const trustedAdminSession = db
      .prepare('SELECT risk_level, mode FROM sessions WHERE id = ?')
      .get(trustedAdminSessionId)
    assert(
      trustedAdminSession.risk_level === 'LOW' &&
        trustedAdminSession.mode === 'NORMAL',
      'Fresh administrator session should be trusted for governance'
    )

    // Analyst workflow: system visibility, scenario simulator, triage and cross-session investigation.
    const analystSessions = await expectStatus(
      request(app).get('/api/analyst/sessions').set(analystAuth),
      200,
      'ADMIN sessions'
    )
    assert(
      analystSessions.body.sessions.some((item) => item.id === sessions.USER.id),
      'ADMIN should see the USER session'
    )

    const investigatorSessionBefore = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(sessions.INVESTIGATOR.id)

    const simulationSessionResponse = await expectStatus(
      request(app).post('/api/simulator/session').set(analystAuth),
      201,
      'Dedicated simulation session'
    )
    const simulationSession = simulationSessionResponse.body.session
    assert(simulationSession?.role === 'USER' && simulationSession.is_simulation === 1, 'Simulation session must be a synthetic USER session')

    const normalScenario = await expectStatus(
      request(app)
        .post('/api/simulator/run')
        .set(analystAuth)
        .send({ scenario: 'NORMAL_ACTIVITY', sessionId: simulationSession.id }),
      201,
      'Normal scenario'
    )
    assert(normalScenario.body.steps.length === 2, 'Normal scenario should create two steps')

    const normalInvestigation = await expectStatus(
      request(app).get('/api/investigation?sessionId=' + encodeURIComponent(simulationSession.id)).set(analystAuth),
      200,
      'Normal investigation'
    )
    assert(
      normalInvestigation.body.detections.every(
        (detection) =>
          detection.rule_name !== 'SENSITIVE_ASSET_BURST' &&
          detection.rule_name !== 'DECOY_ASSET_INTERACTION'
      ),
      'Normal scenario should not trigger the core deception detections'
    )

    const credentialScenario = await expectStatus(
      request(app)
        .post('/api/simulator/run')
        .set(analystAuth)
        .send({ scenario: 'CREDENTIAL_ABUSE', sessionId: simulationSession.id }),
      201,
      'Credential abuse scenario'
    )
    assert(
      credentialScenario.body.steps.some(
        (step) => step.detections && step.detections.some(
          (detection) => detection.rule_name === 'CREDENTIAL_ACCESS_BURST'
        )
      ),
      'Credential abuse scenario did not trigger its detection'
    )

    const privilegeScenario = await expectStatus(
      request(app)
        .post('/api/simulator/run')
        .set(analystAuth)
        .send({ scenario: 'PRIVILEGE_ABUSE', sessionId: simulationSession.id }),
      201,
      'Privilege abuse scenario'
    )
    const analystInvestigation = await expectStatus(
      request(app)
        .get('/api/investigation?sessionId=' + encodeURIComponent(simulationSession.id))
        .set(analystAuth),
      200,
      'Analyst scenario investigation'
    )
    const analystDetectionNames = analystInvestigation.body.detections.map(
      (detection) => detection.rule_name
    )
    assert(
      analystDetectionNames.includes('CREDENTIAL_ACCESS_BURST'),
      'Credential abuse detection was not persisted'
    )
    assert(
      analystDetectionNames.includes('PRIVILEGE_ABUSE_ATTEMPT'),
      'Privilege abuse detection was not persisted'
    )
    console.log('ADMIN_SCENARIO_DETECTIONS=' + JSON.stringify(analystDetectionNames))

    const investigatorSessionAfter = db
      .prepare('SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?')
      .get(sessions.INVESTIGATOR.id)
    assert(
      JSON.stringify(investigatorSessionAfter) === JSON.stringify(investigatorSessionBefore),
      'Controlled scenarios must not change the investigator ADMIN session'
    )
    console.log('ADMIN_SIMULATION_SESSION_ISOLATION=PASS')

    const selectedInvestigation = await expectStatus(
      request(app)
        .get('/api/investigation?sessionId=' + encodeURIComponent(sessions.USER.id))
        .set(analystAuth),
      200,
      'Cross-session investigation'
    )
    assert(
      selectedInvestigation.body.events.some((event) => event.session_id === sessions.USER.id),
      'Cross-session investigation should return target session events'
    )
    assert(selectedInvestigation.body.detections.length > 0, 'Target session should have detections')

    const replay = await expectStatus(
      request(app)
        .get('/api/replay?sessionId=' + encodeURIComponent(sessions.USER.id))
        .set(analystAuth),
      200,
      'Cross-session replay'
    )
    assert(replay.body.timeline.length > 0, 'Replay timeline should not be empty')

    const mitre = await expectStatus(
      request(app)
        .get('/api/mitre?sessionId=' + encodeURIComponent(sessions.USER.id))
        .set(analystAuth),
      200,
      'Cross-session MITRE mapping'
    )
    assert(mitre.body.mappings.some((mapping) => mapping.techniqueId === 'T1083' && mapping.observed), 'MITRE T1083 should be observed')
    assert(mitre.body.mappings.every((mapping) => mapping.simulationOnly !== false), 'MITRE mapping must remain simulation-only')

    const report = await expectStatus(
      request(app)
        .get('/api/reports/incident?sessionId=' + encodeURIComponent(sessions.USER.id))
        .set(analystAuth),
      200,
      'Incident report'
    )
    assert(report.body.events.length > 0, 'Incident report should contain events')

    const csv = await expectStatus(
      request(app)
        .get('/api/reports/incident.csv?sessionId=' + encodeURIComponent(sessions.USER.id))
        .set(analystAuth),
      200,
      'CSV report'
    )
    assert(csv.headers['content-type'].includes('text/csv'), 'CSV content type missing')
    assert(csv.text.includes('record_type'), 'CSV header missing')

    const alerts = await expectStatus(
      request(app)
        .get('/api/analyst/alerts?status=OPEN')
        .set(analystAuth),
      200,
      'Analyst alert queue'
    )
    assert(alerts.body.alerts.length > 0, 'Analyst alert queue should contain the user alert')

    const targetAlert = alerts.body.alerts.find(
      (alert) => alert.session_id === sessions.USER.id
    )
    assert(targetAlert, 'Expected a USER-session alert for analyst triage')

    await expectStatus(
      request(app)
        .post('/api/analyst/alerts/' + targetAlert.id + '/acknowledge')
        .set(analystAuth),
      200,
      'Analyst acknowledge alert'
    )

    console.log('ADMIN_SOC_SCENARIOS_TRIAGE_INVESTIGATION_REPLAY_MITRE_REPORTS=PASS')

    await expectStatus(
      request(app).get('/api/admin/users').set(analystAuth),
      200,
      'SOC administrator control-plane access'
    )
    console.log('ADMIN_RBAC=PASS')

    // Admin governance workflow.
    const adminUsers = await expectStatus(
      request(app).get('/api/admin/users').set(adminAuth),
      200,
      'ADMIN users'
    )
    assert(adminUsers.body.users.length >= 4, 'Admin should see all audit users')

    const secondarySessionBeforeRoleChange = sessions.SECONDARY
    const roleChange = await expectStatus(
      request(app)
        .patch('/api/admin/users/' + users.SECONDARY.id + '/role')
        .set(adminAuth)
        .send({ role: 'ADMIN' }),
      200,
      'Admin role change'
    )
    assert(roleChange.body.user.role === 'ADMIN', 'Role change did not persist')

    const secondaryMeAfterRoleChange = await expectStatus(
      request(app).get('/api/auth/me').set({ Authorization: 'Bearer ' + tokens.SECONDARY }),
      200,
      'Updated session role'
    )
    assert(secondaryMeAfterRoleChange.body.user.role === 'ADMIN', 'Active session did not pick up changed role')

    const createdAdminUser = await expectStatus(
      request(app)
        .post('/api/admin/users')
        .set(adminAuth)
        .send({
          username: unique('created_by_admin'),
          password: 'AdminCreated_' + crypto.randomBytes(6).toString('hex'),
          role: 'USER',
        }),
      201,
      'Admin create user'
    )
    assert(createdAdminUser.body.user.role === 'USER', 'Admin-created user role mismatch')

    const adminAssets = await expectStatus(
      request(app).get('/api/admin/assets?workspaceType=DECOY').set(adminAuth),
      200,
      'Admin decoy assets'
    )
    assert(adminAssets.body.assets.length >= 1, 'Admin should see decoy assets')

    const createdAsset = await expectStatus(
      request(app)
        .post('/api/admin/assets')
        .set(adminAuth)
        .send({
          name: 'Audit_Trap.txt',
          type: 'TEXT',
          sensitivity: 'HIGH',
          workspaceType: 'DECOY',
        }),
      201,
      'Admin create synthetic asset'
    )
    assert(createdAsset.body.asset.workspace_type === 'DECOY', 'Created asset workspace mismatch')

    const assetOff = await expectStatus(
      request(app)
        .patch('/api/admin/assets/' + createdAsset.body.asset.id + '/status')
        .set(adminAuth)
        .send({ isActive: false }),
      200,
      'Disable synthetic asset'
    )
    assert(assetOff.body.asset.is_active === 0, 'Synthetic asset did not disable')

    const assetOn = await expectStatus(
      request(app)
        .patch('/api/admin/assets/' + createdAsset.body.asset.id + '/status')
        .set(adminAuth)
        .send({ isActive: true }),
      200,
      'Enable synthetic asset'
    )
    assert(assetOn.body.asset.is_active === 1, 'Synthetic asset did not re-enable')

    const rulesBefore = await expectStatus(
      request(app).get('/api/admin/detection-rules').set(adminAuth),
      200,
      'Admin rules'
    )
    const burstRule = rulesBefore.body.rules.find((rule) => rule.name === 'SENSITIVE_ASSET_BURST')
    assert(burstRule, 'Sensitive burst rule missing')

    const ruleToggleOff = await expectStatus(
      request(app)
        .patch('/api/admin/detection-rules/' + burstRule.id + '/status')
        .set(adminAuth)
        .send({ isEnabled: false }),
      200,
      'Disable rule'
    )
    assert(ruleToggleOff.body.rule.is_enabled === 0, 'Rule did not disable')

    const ruleToggleOn = await expectStatus(
      request(app)
        .patch('/api/admin/detection-rules/' + burstRule.id + '/status')
        .set(adminAuth)
        .send({ isEnabled: true }),
      200,
      'Enable rule'
    )
    assert(ruleToggleOn.body.rule.is_enabled === 1, 'Rule did not re-enable')

    const policies = await expectStatus(
      request(app).get('/api/admin/policies').set(adminAuth),
      200,
      'Admin policies'
    )
    const mediumPolicy = policies.body.policies.find(
      (policy) => policy.name === 'MONITOR_MEDIUM_RISK'
    )
    assert(mediumPolicy, 'DECEPTION_MEDIUM_RISK policy missing')
    assert(
      mediumPolicy.target_mode === 'MONITORED',
      'MEDIUM policy must select MONITORED'
    )
    assert(
      mediumPolicy.is_enabled === 1,
      'MONITOR_MEDIUM_RISK policy must be enabled'
    )

    const policyToggleOff = await expectStatus(
      request(app)
        .patch('/api/admin/policies/' + mediumPolicy.id + '/status')
        .set(adminAuth)
        .send({ isEnabled: false }),
      200,
      'Disable medium deception policy'
    )
    assert(policyToggleOff.body.policy.is_enabled === 0, 'Policy did not disable')

    const policyToggleOn = await expectStatus(
      request(app)
        .patch('/api/admin/policies/' + mediumPolicy.id + '/status')
        .set(adminAuth)
        .send({ isEnabled: true }),
      200,
      'Enable medium deception policy'
    )
    assert(policyToggleOn.body.policy.is_enabled === 1, 'Policy did not re-enable')

    const ownDeactivate = await expectStatus(
      request(app)
        .patch('/api/admin/users/' + users.ADMIN.id + '/status')
        .set(adminAuth)
        .send({ isActive: false }),
      400,
      'Self deactivation protection'
    )
    assert(ownDeactivate.body.message.includes('cannot deactivate'), 'Self deactivation message missing')

    const terminate = await expectStatus(
      request(app)
        .post('/api/analyst/sessions/' + secondarySessionBeforeRoleChange.id + '/terminate')
        .set(analystAuth),
      200,
      'Analyst terminate session'
    )
    assert(terminate.body.session.status === 'ENDED', 'Target session was not terminated')

    const deactivate = await expectStatus(
      request(app)
        .patch('/api/admin/users/' + users.SECONDARY.id + '/status')
        .set(adminAuth)
        .send({ isActive: false }),
      200,
      'Admin deactivate secondary user'
    )
    assert(deactivate.body.user.is_active === 0, 'Secondary user did not deactivate')

    await expectStatus(
      request(app)
        .get('/api/auth/me')
        .set({ Authorization: 'Bearer ' + tokens.SECONDARY }),
      401,
      'Inactive user token rejection'
    )

    const auditLogs = await expectStatus(
      request(app).get('/api/admin/audit-logs?limit=200').set(adminAuth),
      200,
      'Admin audit logs'
    )
    const auditActions = auditLogs.body.logs.map((log) => log.action)
    for (const action of [
      'USER_CREATED',
      'SYNTHETIC_ASSET_CREATED',
      'SYNTHETIC_ASSET_DISABLED',
      'SYNTHETIC_ASSET_ENABLED',
      'USER_ROLE_CHANGED',
      'DETECTION_RULE_DISABLED',
      'DETECTION_RULE_ENABLED',
      'POLICY_DISABLED',
      'POLICY_ENABLED',
      'SESSION_TERMINATED',
      'USER_DEACTIVATED',
      'ALERT_ACKNOWLEDGED',
    ]) {
      assert(auditActions.includes(action), 'Audit action missing: ' + action)
    }

    console.log('ADMIN_RBAC_ROLE_RULE_POLICY_SESSION_USER_AUDIT=PASS')

    // Database integrity.
    const foreignKeys = db.pragma('foreign_keys', { simple: true })
    const tableNames = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    ).all().map((row) => row.name)

    for (const table of [
      'users',
      'sessions',
      'events',
      'detection_rules',
      'detections',
      'risk_assessments',
      'policies',
      'alerts',
      'audit_logs',
    ]) {
      assert(tableNames.includes(table), 'SQLite table missing: ' + table)
    }

    const counts = {
      users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
      sessions: db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count,
      events: db.prepare('SELECT COUNT(*) AS count FROM events').get().count,
      detections: db.prepare('SELECT COUNT(*) AS count FROM detections').get().count,
      alerts: db.prepare('SELECT COUNT(*) AS count FROM alerts').get().count,
      auditLogs: db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get().count,
    }

    assert(foreignKeys === 1, 'SQLite foreign keys pragma must be ON')
    assert(counts.events > 0 && counts.detections > 0 && counts.alerts > 0, 'Expected persisted security evidence')
    console.log('SQLITE_SCHEMA_FOREIGN_KEYS_PERSISTENCE=PASS')
    console.log('AUDIT_COUNTS=' + JSON.stringify(counts))
    console.log('DEEP_AUDIT_GATE=PASS')
  } finally {
    if (users.INVESTIGATOR) {
      db.prepare('DELETE FROM users WHERE username = ?').run('decoydesk-simulation-' + users.INVESTIGATOR.id)
    }
    for (const user of Object.values(users)) {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
    db.close()
  }
}

main().catch((error) => {
  console.error('DEEP_AUDIT_GATE=FAIL')
  console.error(error)
  process.exit(1)
})
