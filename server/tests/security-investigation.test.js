const crypto = require('crypto')
const request = require('supertest')
const app = require('../src/app')
const { createUser } = require('../src/services/authService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

describe('Security investigation endpoint', () => {
  test('ADMIN sees failed and successful login evidence, sessions, and related alerts together', async () => {
    const username = unique('investigation_admin')
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    await createUser({ username, password, role: 'ADMIN' })

    const failed = await request(app)
      .post('/api/auth/login')
      .set('user-agent', 'SecurityInvestigationTest/1.0')
      .send({ username: unique('unknown_account'), password: 'Wrong_password_123' })
    expect(failed.status).toBe(401)

    const login = await request(app)
      .post('/api/auth/login')
      .set('user-agent', 'SecurityInvestigationTest/1.0')
      .send({ username, password })
    expect(login.status).toBe(200)
    const auth = { Authorization: 'Bearer ' + login.body.token }

    const response = await request(app)
      .get('/api/admin/security-investigation?limit=300')
      .set(auth)

    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.activity)).toBe(true)
    expect(Array.isArray(response.body.alerts)).toBe(true)
    expect(Array.isArray(response.body.sessions)).toBe(true)

    const successful = response.body.activity.find(
      (item) => item.action === 'LOGIN_SUCCESS' && item.username === username
    )
    expect(successful).toBeTruthy()
    expect(successful.session_id).toBeTruthy()
    expect(successful.sourceIp).toBeTruthy()
    expect(successful.created_at).toBeTruthy()

    const failedLogin = response.body.activity.find(
      (item) => item.action === 'LOGIN_FAILED' && item.username.startsWith('unknown_account_')
    )
    expect(failedLogin).toBeTruthy()
    expect(failedLogin.sourceIp).toBeTruthy()
    expect(failedLogin.session_id).toBeNull()

    expect(response.body.sessions.some((session) => session.username === username)).toBe(true)
  })

  test('USER cannot access the admin security investigation endpoint', async () => {
    const username = unique('investigation_user')
    const password = 'Test_' + crypto.randomBytes(10).toString('hex')
    await createUser({ username, password, role: 'USER' })
    const login = await request(app).post('/api/auth/login').send({ username, password })
    expect(login.status).toBe(200)

    const response = await request(app)
      .get('/api/admin/security-investigation')
      .set({ Authorization: 'Bearer ' + login.body.token })

    expect(response.status).toBe(403)
  })

  test('unauthenticated requests are denied before investigation data is returned', async () => {
    const response = await request(app).get('/api/admin/security-investigation')

    expect(response.status).toBe(401)
    expect(response.body).toEqual(expect.objectContaining({ message: expect.any(String) }))
    expect(response.body.activity).toBeUndefined()
    expect(response.body.alerts).toBeUndefined()
    expect(response.body.sessions).toBeUndefined()
  })
})
