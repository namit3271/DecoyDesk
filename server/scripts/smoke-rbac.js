const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function request(url, options = {}) {
  return fetch(url, options)
}

async function login(baseUrl, username, password) {
  const response = await request(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (response.status !== 200) {
    throw new Error('LOGIN_' + username + '_HTTP_' + response.status)
  }

  return response.json()
}

function bearer(token) {
  return { authorization: 'Bearer ' + token }
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const suffix = crypto.randomBytes(6).toString('hex')
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')

  const users = []
  let admin
  let analyst
  let normalUser

  try {
    admin = await createUser({
      username: 'rbac_admin_' + suffix,
      password,
      role: 'ADMIN',
    })
    users.push(admin)

    analyst = await createUser({
      username: 'rbac_analyst_' + suffix,
      password,
      role: 'ANALYST',
    })
    users.push(analyst)

    normalUser = await createUser({
      username: 'rbac_user_' + suffix,
      password,
      role: 'USER',
    })
    users.push(normalUser)

    const adminLogin = await login(baseUrl, admin.username, password)
    const analystLogin = await login(baseUrl, analyst.username, password)
    const userLogin = await login(baseUrl, normalUser.username, password)

    const adminResponse = await request(baseUrl + '/api/admin/users', {
      headers: bearer(adminLogin.token),
    })
    if (adminResponse.status !== 200) {
      throw new Error('ADMIN_EXPECTED_200_GOT_' + adminResponse.status)
    }

    const analystAdminResponse = await request(baseUrl + '/api/admin/users', {
      headers: bearer(analystLogin.token),
    })
    if (analystAdminResponse.status !== 403) {
      throw new Error('ANALYST_ADMIN_EXPECTED_403_GOT_' + analystAdminResponse.status)
    }

    const userAdminResponse = await request(baseUrl + '/api/admin/users', {
      headers: bearer(userLogin.token),
    })
    if (userAdminResponse.status !== 403) {
      throw new Error('USER_ADMIN_EXPECTED_403_GOT_' + userAdminResponse.status)
    }

    const analystResponse = await request(baseUrl + '/api/analyst/sessions', {
      headers: bearer(analystLogin.token),
    })
    if (analystResponse.status !== 200) {
      throw new Error('ANALYST_EXPECTED_200_GOT_' + analystResponse.status)
    }

    const userAnalystResponse = await request(baseUrl + '/api/analyst/sessions', {
      headers: bearer(userLogin.token),
    })
    if (userAnalystResponse.status !== 403) {
      throw new Error('USER_ANALYST_EXPECTED_403_GOT_' + userAnalystResponse.status)
    }

    const publicResponse = await request(baseUrl + '/api/admin/users')
    if (publicResponse.status !== 401) {
      throw new Error('PUBLIC_ADMIN_EXPECTED_401_GOT_' + publicResponse.status)
    }

    const deniedAudit = db.prepare(
      'SELECT COUNT(*) AS count FROM audit_logs WHERE action = ? AND session_id IN (?, ?, ?)'
    ).get(
      'ACCESS_DENIED',
      adminLogin.session.id,
      analystLogin.session.id,
      userLogin.session.id
    )

    if (deniedAudit.count < 2) {
      throw new Error('EXPECTED_ACCESS_DENIED_AUDITS')
    }

    console.log('RBAC_SMOKE=PASS')
  } finally {
    for (const user of users) {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
