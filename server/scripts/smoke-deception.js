const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'deception_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'USER',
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
      if (response.status !== 201) throw new Error('OPEN_HTTP_' + response.status)
    }

    const session = db.prepare(
      'SELECT risk_score, risk_level, mode FROM sessions WHERE id = ?'
    ).get(login.session.id)

    if (session.risk_level !== 'HIGH' || session.mode !== 'DECEPTION') {
      throw new Error('DECEPTION_NOT_ACTIVATED')
    }

    const workspace = await fetch(baseUrl + '/api/workspace', {
      headers: { authorization: 'Bearer ' + login.token },
    }).then((r) => r.json())

    if (workspace.title !== 'My Workspace') {
      throw new Error('DECOY_USER_WORKSPACE_NOT_ACTIVE')
    }

    if (
      workspace.assets.some(
        (asset) =>
          Object.prototype.hasOwnProperty.call(asset, 'sensitivity') ||
          Object.prototype.hasOwnProperty.call(asset, 'workspace_type') ||
          Object.prototype.hasOwnProperty.call(asset, 'data_reference')
      )
    ) {
      throw new Error('DECOY_METADATA_LEAK')
    }

    const audit = db.prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE session_id = ? AND action = 'POLICY_MODE_CHANGE'"
    ).get(login.session.id)

    if (audit.count < 1) throw new Error('POLICY_CHANGE_AUDIT_MISSING')

    console.log('DECEPTION_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
