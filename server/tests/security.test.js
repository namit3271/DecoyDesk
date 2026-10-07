const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(username, password) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username, password })

  expect(response.status).toBe(200)
  return response.body
}

test('security headers are enabled and Express fingerprinting is disabled', async () => {
  const response = await request(app).get('/api/health')

  expect(response.status).toBe(200)
  expect(response.headers['x-content-type-options']).toBe('nosniff')
  expect(response.headers['x-powered-by']).toBeUndefined()
})

test('unapproved browser origin is rejected', async () => {
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'https://evil.example')

  expect(response.status).toBe(403)
  expect(response.body.message).toMatch(/origin is not allowed/i)
})

test('event endpoint rejects an out-of-range risk impact', async () => {
  const password = 'Test_' + crypto.randomBytes(10).toString('hex')
  const user = await createUser({
    username: 'security_event_' + crypto.randomBytes(6).toString('hex'),
    password,
    role: 'ADMIN',
  })

  try {
    const loginData = await login(user.username, password)
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', 'Bearer ' + loginData.token)
      .send({
        eventType: 'USER_ACTION',
        action: 'INVALID_RISK',
        riskImpact: 101,
        details: {},
      })

    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/between -100 and 100/i)
  } finally {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
})

test('credential validation rejects oversized values', async () => {
  const response = await request(app)
    .post('/api/auth/register')
    .send({
      username: 'u'.repeat(51),
      password: 'p'.repeat(8),
    })

  expect(response.status).toBe(400)
  expect(response.body.message).toMatch(/between 3 and 50/i)
})

afterAll(() => {
  db.close()
})
