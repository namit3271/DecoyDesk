const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(baseUrl, username, password) {
  const response = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (response.status !== 200) throw new Error('LOGIN_HTTP_' + response.status)
  return response.json()
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'detect_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ADMIN',
    })

    const loginData = await login(baseUrl, user.username, password)
    const assets = db.prepare(
      "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM', 'HIGH', 'CRITICAL') ORDER BY id LIMIT 5"
    ).all()

    if (assets.length < 5) throw new Error('INSUFFICIENT_SENSITIVE_ASSETS')

    let triggered = false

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

      if (response.status !== 201) throw new Error('EVENT_HTTP_' + response.status)
      const data = await response.json()
      if (data.pipeline?.detections?.length) triggered = true
    }

    if (!triggered) throw new Error('DETECTION_NOT_TRIGGERED')

    const stored = db.prepare(
      "SELECT rule_name, risk_impact, evidence_json FROM detections WHERE session_id = ? ORDER BY id DESC LIMIT 1"
    ).get(loginData.session.id)

    if (!stored || stored.rule_name !== 'SENSITIVE_ASSET_BURST') {
      throw new Error('DETECTION_NOT_PERSISTED')
    }

    const evidence = JSON.parse(stored.evidence_json)

    if (evidence.observedCount < 5 || evidence.assets.length !== 5) {
      throw new Error('DETECTION_EVIDENCE_INVALID')
    }

    const list = await fetch(baseUrl + '/api/detections', {
      headers: {
        authorization: 'Bearer ' + loginData.token,
      },
    })

    if (list.status !== 200) throw new Error('DETECTION_LIST_HTTP_' + list.status)
    const listData = await list.json()

    if (!listData.detections.some((detection) => detection.rule_name === 'SENSITIVE_ASSET_BURST')) {
      throw new Error('DETECTION_LIST_MISSING_RULE')
    }

    console.log('DETECTION_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
