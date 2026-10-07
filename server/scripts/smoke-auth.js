const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const username = `macro6_${Date.now()}`
  const password = `Temp_${crypto.randomBytes(12).toString('hex')}`

  const user = await createUser({
    username,
    password,
    role: 'ADMIN',
  })

  const invalidLogin = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${password}-wrong` }),
  })

  if (invalidLogin.status !== 401) {
    throw new Error(`INVALID_LOGIN_HTTP_${invalidLogin.status}`)
  }

  const login = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (login.status !== 200) {
    throw new Error(`LOGIN_HTTP_${login.status}`)
  }

  const loginData = await login.json()

  if (
    !loginData.token ||
    loginData.user.role !== 'ADMIN' ||
    loginData.session.mode !== 'NORMAL' ||
    loginData.session.riskLevel !== 'LOW'
  ) {
    throw new Error('LOGIN_RESPONSE_INVALID')
  }

  const me = await fetch(baseUrl + '/api/auth/me', {
    headers: {
      authorization: `Bearer ${loginData.token}`,
    },
  })

  if (me.status !== 200) {
    throw new Error(`ME_HTTP_${me.status}`)
  }

  const logout = await fetch(baseUrl + '/api/auth/logout', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${loginData.token}`,
    },
  })

  if (logout.status !== 200) {
    throw new Error(`LOGOUT_HTTP_${logout.status}`)
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  console.log('AUTH_SMOKE=PASS')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
