require('dotenv').config()

const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')
const { generateTotpCode } = require('../src/services/adminMfaService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const username = 'macro6_' + Date.now()
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({ username, password, role: 'ADMIN' })

    const invalidLogin = await fetch(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: password + '-wrong' }),
    })
    if (invalidLogin.status !== 401) {
      throw new Error('INVALID_LOGIN_HTTP_' + invalidLogin.status)
    }

    const login = await fetch(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    if (login.status !== 200) throw new Error('LOGIN_HTTP_' + login.status)

    let loginData = await login.json()
    let authenticated

    if (loginData.mfaSetupRequired) {
      if (!process.env.ADMIN_MFA_SETUP_KEY) {
        throw new Error('ADMIN_MFA_SETUP_KEY_MISSING_FOR_MFA_SMOKE')
      }

      const enrollmentResponse = await fetch(baseUrl + '/api/auth/admin-mfa/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          setupKey: process.env.ADMIN_MFA_SETUP_KEY,
        }),
      })
      if (!enrollmentResponse.ok) {
        throw new Error('MFA_SETUP_HTTP_' + enrollmentResponse.status)
      }
      const enrollment = await enrollmentResponse.json()

      const confirmResponse = await fetch(baseUrl + '/api/auth/admin-mfa/confirm-setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          setupKey: process.env.ADMIN_MFA_SETUP_KEY,
          code: generateTotpCode(enrollment.secret),
        }),
      })
      if (!confirmResponse.ok) {
        throw new Error('MFA_CONFIRM_HTTP_' + confirmResponse.status)
      }
      authenticated = await confirmResponse.json()

      // Password-only login must never issue an admin session after enrollment.
      const secondPasswordLogin = await fetch(baseUrl + '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      if (!secondPasswordLogin.ok) {
        throw new Error('MFA_CHALLENGE_HTTP_' + secondPasswordLogin.status)
      }
      const secondFactor = await secondPasswordLogin.json()
      if (!secondFactor.mfaRequired || secondFactor.token || secondFactor.session) {
        throw new Error('PASSWORD_ONLY_ADMIN_LOGIN_WAS_NOT_BLOCKED')
      }
    } else {
      // Jest/test-mode intentionally bypasses interactive MFA so unit tests can
      // exercise role-scoped APIs without enrolling synthetic admin accounts.
      authenticated = loginData
    }

    if (
      !authenticated.token ||
      authenticated.user.role !== 'ADMIN' ||
      authenticated.session.mode !== 'NORMAL' ||
      authenticated.session.riskLevel !== 'LOW'
    ) {
      throw new Error('LOGIN_RESPONSE_INVALID')
    }

    const me = await fetch(baseUrl + '/api/auth/me', {
      headers: { authorization: 'Bearer ' + authenticated.token },
    })
    if (me.status !== 200) throw new Error('ME_HTTP_' + me.status)

    const logout = await fetch(baseUrl + '/api/auth/logout', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + authenticated.token },
    })
    if (logout.status !== 200) throw new Error('LOGOUT_HTTP_' + logout.status)

    console.log('AUTH_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
