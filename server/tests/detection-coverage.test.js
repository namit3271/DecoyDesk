const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function makeUser() {
  const password = 'Detect_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'detect_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'USER',
  })

  const response = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password })

  expect(response.status).toBe(200)

  return {
    user,
    auth: { Authorization: 'Bearer ' + response.body.token },
  }
}

test('rapid search, sensitive download and decoy portal each create meaningful detections', async () => {
  const account = await makeUser()

  try {
    const workspace = await request(app).get('/api/workspace').set(account.auth)

    expect(workspace.status).toBe(200)

    for (let index = 0; index < 4; index += 1) {
      const search = await request(app)
        .post('/api/workspace/search')
        .set(account.auth)
        .send({ query: 'Payroll' + index })

      expect(search.status).toBe(200)
    }

    const highAsset = workspace.body.assets.find((asset) =>
      ['HIGH', 'CRITICAL'].includes(asset.sensitivity)
    )

    expect(highAsset).toBeTruthy()

    const download = await request(app)
      .post('/api/workspace/assets/' + highAsset.id + '/download')
      .set(account.auth)

    expect(download.status).toBe(201)

    const afterSignals = await request(app)
      .get('/api/dashboard')
      .set(account.auth)

    expect(afterSignals.status).toBe(200)

    const names = afterSignals.body.recentDetections.map(
      (detection) => detection.rule_name
    )

    expect(names).toContain('RAPID_ASSET_SEARCH')
    expect(names).toContain('SENSITIVE_ASSET_DOWNLOAD')

    const sensitiveAssets = workspace.body.assets
      .filter((asset) =>
        ['MEDIUM', 'HIGH', 'CRITICAL'].includes(asset.sensitivity)
      )
      .slice(0, 5)

    for (const asset of sensitiveAssets) {
      const open = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/open')
        .set(account.auth)

      expect(open.status).toBe(201)
    }

    const decoyWorkspace = await request(app)
      .get('/api/workspace')
      .set(account.auth)

    expect(decoyWorkspace.status).toBe(200)
    expect(decoyWorkspace.body.workspaceType).toBe('DECOY')

    const portal = await request(app)
      .post('/api/workspace/decoy-portal/interact')
      .set(account.auth)

    expect(portal.status).toBe(201)
    expect(portal.body.pipeline.detections).toEqual(expect.any(Array))

    const finalDashboard = await request(app)
      .get('/api/dashboard')
      .set(account.auth)

    const finalNames = finalDashboard.body.recentDetections.map(
      (detection) => detection.rule_name
    )

    expect(finalNames).toContain('DECOY_PORTAL_INTERACTION')
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
  }
})

afterAll(() => {
  db.close()
})
