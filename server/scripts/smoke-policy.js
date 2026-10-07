const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')
const { evaluateSessionPolicy, applyPolicy } = require('../src/services/policyService')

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
      username: 'policy_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'USER',
    })

    const session = await login(baseUrl, user.username, password)

    db.prepare(
      "UPDATE sessions SET risk_score = 35, risk_level = 'MEDIUM' WHERE id = ?"
    ).run(session.session.id)

    const medium = evaluateSessionPolicy(session.session.id)
    if (medium.decision.targetMode !== 'MONITORED') {
      throw new Error('MEDIUM_POLICY_INVALID')
    }

    db.prepare(
      "UPDATE sessions SET risk_score = 65, risk_level = 'HIGH' WHERE id = ?"
    ).run(session.session.id)

    const high = applyPolicy(session.session.id)
    if (!high || high.newMode !== 'DECEPTION' || !high.changed) {
      throw new Error('HIGH_POLICY_INVALID')
    }

    const stored = db.prepare(
      'SELECT mode FROM sessions WHERE id = ?'
    ).get(session.session.id)

    if (stored.mode !== 'DECEPTION') {
      throw new Error('POLICY_MODE_NOT_PERSISTED')
    }

    const audit = db.prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE session_id = ? AND action = 'POLICY_MODE_CHANGE'"
    ).get(session.session.id)

    if (audit.count < 1) throw new Error('POLICY_AUDIT_MISSING')

    console.log('POLICY_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
