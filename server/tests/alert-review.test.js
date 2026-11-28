const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

async function makeAccount(role) {
  const password = 'AlertReview_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: unique(role.toLowerCase()),
    password,
    role,
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ username: user.username, password })

  expect(login.status).toBe(200)
  return {
    user,
    session: login.body.session,
    auth: { Authorization: 'Bearer ' + login.body.token },
  }
}

describe('Admin alert review workflow', () => {
  test('records an outcome and required note with reviewer identity and timestamp', async () => {
    const admin = await makeAccount('ADMIN')
    const target = await makeAccount('USER')
    const alertId = db
      .prepare(
        'INSERT INTO alerts (session_id, severity, title, message) VALUES (?, ?, ?, ?)'
      )
      .run(
        target.session.id,
        'HIGH',
        'Review test alert',
        'A controlled test event needs review.'
      ).lastInsertRowid

    try {
      const reviewed = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({
          outcome: 'FALSE_POSITIVE',
          note: 'The activity was caused by an approved test.',
        })

      expect(reviewed.status).toBe(200)
      expect(reviewed.body.alert).toEqual(
        expect.objectContaining({
          id: alertId,
          status: 'CLOSED',
          review: expect.objectContaining({
            outcome: 'FALSE_POSITIVE',
            note: 'The activity was caused by an approved test.',
            reviewer: admin.user.username,
            reviewerId: admin.user.id,
            reviewedAt: expect.any(String),
          }),
        })
      )

      const audit = db
        .prepare(
          "SELECT user_id, session_id, action, target_type, target_id, details_json, created_at FROM audit_logs WHERE action = 'ALERT_REVIEWED' AND target_id = ? ORDER BY id DESC LIMIT 1"
        )
        .get(String(alertId))
      expect(audit.user_id).toBe(admin.user.id)
      expect(audit.session_id).toBe(admin.session.id)
      expect(audit.target_type).toBe('ALERT')
      expect(audit.created_at).toBeTruthy()
      expect(JSON.parse(audit.details_json)).toEqual(
        expect.objectContaining({
          outcome: 'FALSE_POSITIVE',
          note: 'The activity was caused by an approved test.',
          previousStatus: 'OPEN',
          newStatus: 'CLOSED',
        })
      )

      const listed = await request(app)
        .get('/api/analyst/alerts?limit=20')
        .set(admin.auth)
      const storedAlert = listed.body.alerts.find((item) => item.id === alertId)
      expect(storedAlert.review.outcome).toBe('FALSE_POSITIVE')
      expect(storedAlert.review.reviewer).toBe(admin.user.username)

      const duplicate = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({ outcome: 'BENIGN', note: 'Second review attempt.' })
      expect(duplicate.status).toBe(409)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        target.user.id
      )
    }
  })

  test('validates outcomes and requires a non-empty note', async () => {
    const admin = await makeAccount('ADMIN')
    const target = await makeAccount('USER')
    const alertId = db
      .prepare(
        'INSERT INTO alerts (session_id, severity, title, message) VALUES (?, ?, ?, ?)'
      )
      .run(
        target.session.id,
        'MEDIUM',
        'Validation alert',
        'Test data.'
      ).lastInsertRowid

    try {
      const missingNote = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({ outcome: 'BENIGN', note: '   ' })
      expect(missingNote.status).toBe(400)

      const invalidOutcome = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({ outcome: 'UNVERIFIED', note: 'A valid note.' })
      expect(invalidOutcome.status).toBe(400)

      const longNote = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({ outcome: 'BENIGN', note: 'x'.repeat(1001) })
      expect(longNote.status).toBe(400)

      const missingAlert = await request(app)
        .post('/api/analyst/alerts/999999/review')
        .set(admin.auth)
        .send({ outcome: 'BENIGN', note: 'Alert does not exist.' })
      expect(missingAlert.status).toBe(404)

      const userCannotReview = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(target.auth)
        .send({ outcome: 'BENIGN', note: 'User role must be denied.' })
      expect(userCannotReview.status).toBe(403)
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        target.user.id
      )
    }
  })

  test('needs-follow-up keeps the alert acknowledged rather than closing it', async () => {
    const admin = await makeAccount('ADMIN')
    const target = await makeAccount('USER')
    const alertId = db
      .prepare(
        'INSERT INTO alerts (session_id, severity, title, message) VALUES (?, ?, ?, ?)'
      )
      .run(
        target.session.id,
        'LOW',
        'Follow-up alert',
        'Awaiting further review.'
      ).lastInsertRowid

    try {
      const response = await request(app)
        .post('/api/analyst/alerts/' + alertId + '/review')
        .set(admin.auth)
        .send({
          outcome: 'NEEDS_FOLLOW_UP',
          note: 'Need more context from the account owner.',
        })

      expect(response.status).toBe(200)
      expect(response.body.alert.status).toBe('ACKNOWLEDGED')
      expect(response.body.alert.review.outcome).toBe('NEEDS_FOLLOW_UP')
    } finally {
      db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(
        admin.user.id,
        target.user.id
      )
    }
  })
})

afterAll(() => {
  db.close()
})
