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
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'event_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'USER',
    })

    const loginData = await login(baseUrl, user.username, password)
    const assets = db.prepare(
      "SELECT id, name FROM assets WHERE workspace_type = 'NORMAL' ORDER BY id LIMIT 2"
    ).all()

    if (assets.length < 2) {
      throw new Error('NORMAL_ASSETS_MISSING')
    }

    for (const asset of assets) {
      const response = await fetch(
        baseUrl + '/api/workspace/assets/' + asset.id + '/open',
        {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + loginData.token,
          },
        }
      )

      if (response.status !== 201) {
        throw new Error('EVENT_HTTP_' + response.status)
      }
    }

    const events = db.prepare(
      "SELECT event_type, action, asset_id FROM events WHERE session_id = ? ORDER BY id"
    ).all(loginData.session.id)

    if (events.length !== 2) {
      throw new Error('EXPECTED_2_EVENTS_GOT_' + events.length)
    }

    if (events.some((event) => event.event_type !== 'ASSET_VIEW')) {
      throw new Error('EVENT_TYPE_INVALID')
    }

    console.log('EVENT_SMOKE=PASS')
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
