const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'replay_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ANALYST',
    })

    const login = await fetch(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user.username, password }),
    }).then((r) => r.json())

    const assets = db.prepare(
      "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM','HIGH','CRITICAL') ORDER BY id LIMIT 5"
    ).all()

    for (const asset of assets) {
      const response = await fetch(
        baseUrl + '/api/workspace/assets/' + asset.id + '/open',
        {
          method: 'POST',
          headers: { authorization: 'Bearer ' + login.token },
        }
      )
      if (response.status !== 201) {
        throw new Error('EVENT_HTTP_' + response.status)
      }
    }

    const response = await fetch(baseUrl + '/api/replay', {
      headers: { authorization: 'Bearer ' + login.token },
    })

    if (response.status !== 200) throw new Error('REPLAY_HTTP_' + response.status)

    const replay = await response.json()

    const kinds = new Set(replay.timeline.map((item) => item.kind))

    if (!kinds.has('EVENT') || !kinds.has('DETECTION') || !kinds.has('RISK_UPDATED')) {
      throw new Error('REPLAY_MISSING_SECURITY_STAGES')
    }

    if (!kinds.has('POLICY_MODE_CHANGE')) {
      throw new Error('REPLAY_MISSING_POLICY_STAGE')
    }

    if (replay.timeline.length < 8) {
      throw new Error('REPLAY_TOO_SHORT')
    }

    console.log('REPLAY_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
