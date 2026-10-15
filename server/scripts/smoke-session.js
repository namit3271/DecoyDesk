const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(baseUrl, username, password) {
  const response = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (response.status !== 200) {
    throw new Error('LOGIN_HTTP_' + response.status)
  }

  return response.json()
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const suffix = crypto.randomBytes(6).toString('hex')
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'session_' + suffix,
      password,
      role: 'ADMIN',
    })

    const first = await login(baseUrl, user.username, password)
    const second = await login(baseUrl, user.username, password)

    if (first.session.id === second.session.id) {
      throw new Error('SESSION_IDS_NOT_UNIQUE')
    }

    const listResponse = await fetch(baseUrl + '/api/auth/sessions', {
      headers: {
        authorization: 'Bearer ' + first.token,
      },
    })

    if (listResponse.status !== 200) {
      throw new Error('SESSION_LIST_HTTP_' + listResponse.status)
    }

    const listData = await listResponse.json()
    if (listData.sessions.length < 2) {
      throw new Error('MULTIPLE_SESSIONS_NOT_PERSISTED')
    }

    const heartbeat = await fetch(baseUrl + '/api/auth/heartbeat', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + first.token,
      },
    })

    if (heartbeat.status !== 200) {
      throw new Error('HEARTBEAT_HTTP_' + heartbeat.status)
    }

    const heartbeatData = await heartbeat.json()
    if (heartbeatData.session.status !== 'ACTIVE') {
      throw new Error('HEARTBEAT_SESSION_NOT_ACTIVE')
    }

    const logout = await fetch(baseUrl + '/api/auth/logout', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + first.token,
      },
    })

    if (logout.status !== 200) {
      throw new Error('LOGOUT_HTTP_' + logout.status)
    }

    const endedMe = await fetch(baseUrl + '/api/auth/me', {
      headers: {
        authorization: 'Bearer ' + first.token,
      },
    })

    if (endedMe.status !== 401) {
      throw new Error('ENDED_SESSION_EXPECTED_401_GOT_' + endedMe.status)
    }

    const activeSecond = await fetch(baseUrl + '/api/auth/me', {
      headers: {
        authorization: 'Bearer ' + second.token,
      },
    })

    if (activeSecond.status !== 200) {
      throw new Error('SECOND_SESSION_SHOULD_REMAIN_ACTIVE')
    }

    const sessions = db.prepare(
      'SELECT status, COUNT(*) AS count FROM sessions WHERE user_id = ? GROUP BY status'
    ).all(user.id)

    const ended = sessions.find((row) => row.status === 'ENDED')
    const active = sessions.find((row) => row.status === 'ACTIVE')

    if (!ended || ended.count < 1 || !active || active.count < 1) {
      throw new Error('SESSION_LIFECYCLE_NOT_PERSISTED')
    }

    console.log('SESSION_SMOKE=PASS')
  } finally {
    if (user) {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
