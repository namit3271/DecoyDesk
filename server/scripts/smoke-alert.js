const fs = require('fs')
const crypto = require('crypto')
const path = require('path')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'alert_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ADMIN',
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

    const alerts = db.prepare(
      "SELECT id, severity, title, status FROM alerts WHERE session_id = ? ORDER BY id DESC"
    ).all(login.session.id)

    if (!alerts.length) throw new Error('ALERT_NOT_CREATED')
    if (alerts[0].status !== 'OPEN') throw new Error('ALERT_STATUS_INVALID')

    const listResponse = await fetch(baseUrl + '/api/alerts', {
      headers: { authorization: 'Bearer ' + login.token },
    })

    if (listResponse.status !== 200) {
      throw new Error('ALERT_LIST_HTTP_' + listResponse.status)
    }

    const listData = await listResponse.json()
    if (!listData.alerts.length) throw new Error('ALERT_LIST_EMPTY')

    const acknowledge = await fetch(
      baseUrl + '/api/alerts/' + listData.alerts[0].id + '/acknowledge',
      {
        method: 'POST',
        headers: { authorization: 'Bearer ' + login.token },
      }
    )

    if (acknowledge.status !== 200) {
      throw new Error('ALERT_ACK_HTTP_' + acknowledge.status)
    }

    const logPath = path.resolve(__dirname, '../logs/decoydesk.log')
    if (!fs.existsSync(logPath)) throw new Error('WINSTON_LOG_MISSING')

    const logContent = fs.readFileSync(logPath, 'utf8')
    if (!logContent.includes('Security alert created')) {
      throw new Error('WINSTON_ALERT_LOG_MISSING')
    }

    console.log('ALERT_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
