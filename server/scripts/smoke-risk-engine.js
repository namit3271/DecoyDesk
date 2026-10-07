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
      username: 'risk_engine_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'USER',
    })

    const loginData = await login(baseUrl, user.username, password)
    const initialScore = loginData.session.riskScore

    const assets = db.prepare(
      "SELECT id FROM assets WHERE workspace_type = 'NORMAL' AND sensitivity IN ('MEDIUM','HIGH','CRITICAL') ORDER BY id LIMIT 5"
    ).all()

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

    const riskResponse = await fetch(baseUrl + '/api/risk', {
      headers: {
        authorization: 'Bearer ' + loginData.token,
      },
    })

    if (riskResponse.status !== 200) {
      throw new Error('RISK_API_HTTP_' + riskResponse.status)
    }

    const risk = await riskResponse.json()

    if (risk.session.risk_score <= initialScore) {
      throw new Error('RISK_SCORE_DID_NOT_INCREASE')
    }

    if (risk.session.risk_level !== 'MEDIUM') {
      throw new Error('EXPECTED_MEDIUM_RISK_GOT_' + risk.session.risk_level)
    }

    if (!risk.timeline.some((entry) => entry.stage === 'CONTINUOUS')) {
      throw new Error('CONTINUOUS_RISK_NOT_PERSISTED')
    }

    const detectionCount = db.prepare(
      'SELECT COUNT(*) AS count FROM detections WHERE session_id = ?'
    ).get(loginData.session.id)

    if (detectionCount.count < 1) {
      throw new Error('DETECTION_MISSING_FOR_RISK_UPDATE')
    }

    console.log('RISK_ENGINE_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
