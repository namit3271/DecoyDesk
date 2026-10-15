const crypto = require('crypto')

const originalDownloadLimit = process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES
process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES = '2'

const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

test('download limiter throttles bulk extraction per authenticated session and audits the block', async () => {
  const password = 'Download_' + crypto.randomBytes(8).toString('hex')
  const user = await createUser({
    username: unique('download_limit'),
    password,
    role: 'USER',
  })

  try {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ username: user.username, password })
    expect(login.status).toBe(200)

    const auth = { Authorization: 'Bearer ' + login.body.token }
    const workspace = await request(app).get('/api/workspace').set(auth)
    expect(workspace.status).toBe(200)

    const fileNames = [
      'Access_Log.txt',
      'Employee_List.xlsx',
      'Project_Timeline.xlsx',
    ]
    const assets = fileNames.map((name) =>
      workspace.body.assets.find((asset) => asset.name === name)
    )
    expect(assets.every(Boolean)).toBe(true)

    for (const asset of assets.slice(0, 2)) {
      const response = await request(app)
        .post('/api/workspace/assets/' + asset.id + '/download')
        .set(auth)
      expect(response.status).toBe(201)
      expect(response.body.download.completed).toBe(true)
    }

    const blocked = await request(app)
      .post('/api/workspace/assets/' + assets[2].id + '/download')
      .set(auth)
    expect(blocked.status).toBe(429)
    expect(blocked.body.message).toMatch(/download limit reached/i)

    const successfulDownloads = db
      .prepare(
        "SELECT COUNT(*) AS count FROM events WHERE session_id = ? AND event_type = 'ASSET_DOWNLOAD'"
      )
      .get(login.body.session.id)
    expect(successfulDownloads.count).toBe(2)

    const blockedAudit = db
      .prepare(
        "SELECT COUNT(*) AS count FROM audit_logs WHERE session_id = ? AND action = 'ASSET_DOWNLOAD_RATE_LIMITED'"
      )
      .get(login.body.session.id)
    expect(blockedAudit.count).toBe(1)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

afterAll(() => {
  if (originalDownloadLimit === undefined) {
    delete process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES
  } else {
    process.env.ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES = originalDownloadLimit
  }
  db.close()
})
