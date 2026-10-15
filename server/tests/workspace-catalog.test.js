const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')
const { WORKSPACE_ASSET_CATALOG } = require('../src/db/workspaceCatalog')
const {
  getAssetPreview,
  sanitizePreviewForUser,
  buildDownloadContent,
} = require('../src/services/workspaceService')
const { buildDownloadArtifact } = require('../src/services/documentArtifactService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function makeUser() {
  const password = 'CatalogTest_' + crypto.randomBytes(12).toString('hex')
  const user = await createUser({
    username: unique('catalog_user'),
    password,
    role: 'USER',
  })
  const login = await request(app).post('/api/auth/login').send({
    username: user.username,
    password,
  })
  expect(login.status).toBe(200)
  return {
    user,
    sessionId: login.body.session.id,
    auth: { Authorization: 'Bearer ' + login.body.token },
  }
}

describe('paired 17-file deception workspace', () => {
  test('file count and public IDs stay stable while backing content switches to decoys', async () => {
    const account = await makeUser()
    let adminUser = null

    try {
      expect(WORKSPACE_ASSET_CATALOG).toHaveLength(17)
      const normalBackingCount = db
        .prepare(
          "SELECT COUNT(*) AS count FROM assets WHERE workspace_type = 'NORMAL' AND is_active = 1 AND id IN (" +
            WORKSPACE_ASSET_CATALOG.map(() => '?').join(',') +
            ')'
        )
        .get(...WORKSPACE_ASSET_CATALOG.map((item) => item.normalId)).count
      const decoyBackingCount = db
        .prepare(
          "SELECT COUNT(*) AS count FROM assets WHERE workspace_type = 'DECOY' AND is_active = 1 AND id IN (" +
            WORKSPACE_ASSET_CATALOG.map(() => '?').join(',') +
            ')'
        )
        .get(...WORKSPACE_ASSET_CATALOG.map((item) => item.decoyId)).count
      expect(normalBackingCount).toBe(17)
      expect(decoyBackingCount).toBe(17)

      const normalResponse = await request(app)
        .get('/api/workspace')
        .set(account.auth)
      expect(normalResponse.status).toBe(200)
      expect(normalResponse.body.assets).toHaveLength(17)
      expect(
        new Set(normalResponse.body.assets.map((asset) => asset.name)).size
      ).toBe(17)
      expect(normalResponse.body).not.toHaveProperty('workspaceType')
      expect(
        normalResponse.body.assets.every(
          (asset) =>
            !('workspace_type' in asset) &&
            !('data_reference' in asset) &&
            !('sensitivity' in asset)
        )
      ).toBe(true)

      const normalByName = new Map(
        normalResponse.body.assets.map((asset) => [asset.name, asset.id])
      )
      const initialLogAsset = normalResponse.body.assets.find(
        (asset) => asset.name === 'Access_Log.txt'
      )
      expect(initialLogAsset).toBeTruthy()

      const normalLogOpen = await request(app)
        .post('/api/workspace/assets/' + initialLogAsset.id + '/open')
        .set(account.auth)
      expect(normalLogOpen.status).toBe(201)
      expect(normalLogOpen.body.preview.content).toContain('09:14:22Z')
      expect(normalLogOpen.body.asset.id).toBe(initialLogAsset.id)

      // Five distinct sensitive file views inside 30 seconds must trigger the existing policy.
      for (const name of [
        'API_Configuration.txt',
        'Credentials.txt',
        'Backup_Documents.zip',
        'Backup_Manifest.zip',
      ]) {
        const asset = normalResponse.body.assets.find(
          (item) => item.name === name
        )
        const opened = await request(app)
          .post('/api/workspace/assets/' + asset.id + '/open')
          .set(account.auth)
        expect(opened.status).toBe(201)
      }

      const session = db
        .prepare('SELECT mode FROM sessions WHERE id = ?')
        .get(account.sessionId)
      expect(session.mode).toBe('DECEPTION')

      const decoyResponse = await request(app)
        .get('/api/workspace')
        .set(account.auth)
      expect(decoyResponse.status).toBe(200)
      expect(decoyResponse.body.assets).toHaveLength(17)
      expect(
        new Set(decoyResponse.body.assets.map((asset) => asset.name)).size
      ).toBe(17)
      expect(
        new Map(
          decoyResponse.body.assets.map((asset) => [asset.name, asset.id])
        )
      ).toEqual(normalByName)

      const decoySearch = await request(app)
        .post('/api/workspace/search')
        .set(account.auth)
        .send({ query: '' })
      expect(decoySearch.status).toBe(200)
      expect(decoySearch.body.assets).toHaveLength(17)
      expect(
        new Map(decoySearch.body.assets.map((asset) => [asset.name, asset.id]))
      ).toEqual(normalByName)

      const decoyLogOpen = await request(app)
        .post('/api/workspace/assets/' + initialLogAsset.id + '/open')
        .set(account.auth)
      expect(decoyLogOpen.status).toBe(201)
      expect(decoyLogOpen.body.asset.id).toBe(initialLogAsset.id)
      expect(decoyLogOpen.body.preview.content).toContain('09:16:12Z')
      expect(decoyLogOpen.body.preview.content).not.toBe(
        normalLogOpen.body.preview.content
      )
      expect(decoyLogOpen.body.asset).not.toHaveProperty('workspace_type')
      expect(decoyLogOpen.body.asset).not.toHaveProperty('data_reference')
      expect(decoyLogOpen.body.asset).not.toHaveProperty('sensitivity')
      expect(JSON.stringify(decoyLogOpen.body)).not.toMatch(
        /DECOY RESOURCE|DECOY_ONLY|TRAP/i
      )
      expect(decoyLogOpen.body).not.toHaveProperty('event')
      expect(decoyLogOpen.body).not.toHaveProperty('pipeline')

      const latestView = db
        .prepare(
          "SELECT a.workspace_type, a.name FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_VIEW' ORDER BY e.id DESC LIMIT 1"
        )
        .get(account.sessionId)
      expect(latestView).toEqual({
        workspace_type: 'DECOY',
        name: 'Access_Log.txt',
      })

      const decoyInteraction = db
        .prepare(
          "SELECT id, evidence_json FROM detections WHERE session_id = ? AND rule_name = 'DECOY_ASSET_INTERACTION' ORDER BY id ASC LIMIT 1"
        )
        .get(account.sessionId)
      expect(decoyInteraction).toBeTruthy()
      const decoyInteractionEvidence = JSON.parse(decoyInteraction.evidence_json)
      expect(decoyInteractionEvidence.workspaceType).toBe('DECOY')
      expect(typeof decoyInteractionEvidence.assetName).toBe('string')

      const decoyInteractionAlert = db
        .prepare(
          'SELECT title, message, severity FROM alerts WHERE detection_id = ?'
        )
        .get(decoyInteraction.id)
      expect(decoyInteractionAlert).toBeTruthy()
      expect(decoyInteractionAlert.title).toBe('Decoy asset interaction detected')
      expect(decoyInteractionAlert.message).toContain(decoyInteractionEvidence.assetName)

      const directDecoyId = await request(app)
        .post('/api/workspace/assets/asset-access-log-decoy/open')
        .set(account.auth)
      expect(directDecoyId.status).toBe(404)

      // The same public ID now downloads the decoy backing asset, while keeping
      // the public filename stable and avoiding internal deception metadata.
      const normalLogAsset = db
        .prepare('SELECT * FROM assets WHERE id = ?')
        .get(initialLogAsset.id)
      const normalLogArtifact = buildDownloadArtifact(
        normalLogAsset,
        sanitizePreviewForUser(getAssetPreview(normalLogAsset))
      )
      const decoyLogDownload = await request(app)
        .post('/api/workspace/assets/' + initialLogAsset.id + '/download')
        .set(account.auth)
      expect(decoyLogDownload.status).toBe(201)
      expect(decoyLogDownload.body.download.completed).toBe(true)
      expect(decoyLogDownload.body.download.filename).toBe('Access_Log.txt')
      expect(decoyLogDownload.body.download.contentBase64).toBeTruthy()
      expect(decoyLogDownload.body.download.synthetic).toBe(true)
      expect(decoyLogDownload.body.asset.id).toBe(initialLogAsset.id)
      expect(decoyLogDownload.body.asset).not.toHaveProperty('workspace_type')
      expect(decoyLogDownload.body.asset).not.toHaveProperty('data_reference')
      expect(decoyLogDownload.body.asset).not.toHaveProperty('sensitivity')
      expect(decoyLogDownload.body).not.toHaveProperty('event')
      expect(decoyLogDownload.body).not.toHaveProperty('pipeline')
      expect(decoyLogDownload.body.preview.content).toContain('09:16:12Z')
      expect(decoyLogDownload.body.download.contentBase64).not.toBe(
        normalLogArtifact.contentBase64
      )

      const latestDownload = db
        .prepare(
          "SELECT a.workspace_type, a.name FROM events e JOIN assets a ON a.id = e.asset_id WHERE e.session_id = ? AND e.event_type = 'ASSET_DOWNLOAD' ORDER BY e.id DESC LIMIT 1"
        )
        .get(account.sessionId)
      expect(latestDownload).toEqual({
        workspace_type: 'DECOY',
        name: 'Access_Log.txt',
      })

      const decoyDownloadDetection = db
        .prepare(
          "SELECT id, evidence_json FROM detections WHERE session_id = ? AND rule_name = 'DECOY_DOWNLOAD' ORDER BY id DESC LIMIT 1"
        )
        .get(account.sessionId)
      expect(decoyDownloadDetection).toBeTruthy()
      const decoyDownloadEvidence = JSON.parse(decoyDownloadDetection.evidence_json)
      expect(decoyDownloadEvidence.workspaceType).toBe('DECOY')
      expect(decoyDownloadEvidence.events[0].assetName).toBe('Access_Log.txt')

      const decoyDownloadAlert = db
        .prepare(
          'SELECT title, message, severity FROM alerts WHERE detection_id = ?'
        )
        .get(decoyDownloadDetection.id)
      expect(decoyDownloadAlert).toBeTruthy()
      expect(decoyDownloadAlert.title).toBe('Decoy file download detected')
      expect(decoyDownloadAlert.message).toContain('Access_Log.txt')

      // The admin investigation endpoint should surface both server-side alerts.
      const adminPassword = 'CatalogAdmin_' + crypto.randomBytes(12).toString('hex')
      adminUser = await createUser({
        username: unique('catalog_admin'),
        password: adminPassword,
        role: 'ADMIN',
      })
      const adminLogin = await request(app)
        .post('/api/auth/login')
        .send({ username: adminUser.username, password: adminPassword })
      expect(adminLogin.status).toBe(200)
      const investigation = await request(app)
        .get('/api/admin/security-investigation?limit=300')
        .set({ Authorization: 'Bearer ' + adminLogin.body.token })
      expect(investigation.status).toBe(200)
      const sessionAlerts = investigation.body.alerts.filter(
        (alert) => alert.session_id === account.sessionId
      )
      expect(sessionAlerts.map((alert) => alert.title)).toContain(
        'Decoy asset interaction detected'
      )
      expect(sessionAlerts.map((alert) => alert.title)).toContain(
        'Decoy file download detected'
      )

      for (const item of WORKSPACE_ASSET_CATALOG) {
        const normalAsset = db
          .prepare('SELECT * FROM assets WHERE id = ?')
          .get(item.normalId)
        const decoyAsset = db
          .prepare('SELECT * FROM assets WHERE id = ?')
          .get(item.decoyId)
        const normalPreview = sanitizePreviewForUser(getAssetPreview(normalAsset))
        const decoyPreview = sanitizePreviewForUser(getAssetPreview(decoyAsset))

        // Do not reveal the backing workspace or deception markers in any user-facing preview.
        const internalMarker =
          /DECOY|NORMAL RESOURCE|TRAP|synthetic:\/\/|intentionally synthetic|fabricated|controlled deception/i
        expect(JSON.stringify(normalPreview)).not.toMatch(internalMarker)
        expect(JSON.stringify(decoyPreview)).not.toMatch(internalMarker)

        const normalContent = buildDownloadContent(normalPreview)
        const decoyContent = buildDownloadContent(decoyPreview)
        const normalArtifact = buildDownloadArtifact(normalAsset, normalPreview)
        const decoyArtifact = buildDownloadArtifact(decoyAsset, decoyPreview)
        const normalBytes = Buffer.from(normalArtifact.contentBase64, 'base64')
        const decoyBytes = Buffer.from(decoyArtifact.contentBase64, 'base64')

        expect(normalAsset.name).toBe(decoyAsset.name)
        expect(normalAsset.type).toBe(decoyAsset.type)
        expect(normalContent).not.toBe(decoyContent)
        expect(normalArtifact.filename).toBe(item.name)
        expect(decoyArtifact.filename).toBe(item.name)
        const expectedContentType = {
          PDF: 'application/pdf',
          SPREADSHEET: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          TEXT: 'text/plain; charset=utf-8',
          ARCHIVE: 'application/zip',
        }[item.type]
        expect(normalArtifact.contentType).toBe(expectedContentType)
        expect(normalArtifact.sizeBytes).toBeGreaterThan(100)
        expect(decoyArtifact.sizeBytes).toBeGreaterThan(100)
        expect(normalBytes.equals(decoyBytes)).toBe(false)

        if (item.type === 'PDF') {
          expect(normalBytes.subarray(0, 8).toString('ascii')).toBe('%PDF-1.4')
          expect(normalBytes.toString('ascii')).toContain('%%EOF')
        } else if (['SPREADSHEET', 'DOCX', 'PPTX', 'ARCHIVE'].includes(item.type)) {
          expect(normalBytes.subarray(0, 4).toString('hex')).toBe('504b0304')
          const packageText = normalBytes.toString('latin1')
          if (item.type === 'SPREADSHEET') {
            expect(packageText).toContain('[Content_Types].xml')
            expect(packageText).toContain('xl/worksheets/sheet1.xml')
          }
          if (item.type === 'DOCX') {
            expect(packageText).toContain('[Content_Types].xml')
            expect(packageText).toContain('word/document.xml')
          }
          if (item.type === 'PPTX') {
            expect(packageText).toContain('[Content_Types].xml')
            expect(packageText).toContain('ppt/slides/slide1.xml')
            expect(packageText).toContain('ppt/slides/slide5.xml')
          }
          if (item.type === 'ARCHIVE') {
            if (item.key === 'backup-manifest') {
              expect(packageText).toContain('inventory.csv')
              expect(packageText).toContain('retention-policy.pdf')
            } else {
              expect(packageText).toContain('project-notes.pdf')
              expect(packageText).toContain('employee-list.xlsx')
            }
          }
        } else if (item.type === 'TEXT') {
          expect(normalBytes.toString('utf8')).toContain('\n')
        }
      }
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(account.user.id)
      if (adminUser) {
        db.prepare('DELETE FROM users WHERE id = ?').run(adminUser.id)
      }
    }
  })
})

afterAll(() => {
  db.close()
})
