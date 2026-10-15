const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'dashboard_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ADMIN',
    })

    const login = await fetch(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user.username, password }),
    }).then((r) => r.json())

    const dashboardResponse = await fetch(baseUrl + '/api/dashboard', {
      headers: { authorization: 'Bearer ' + login.token },
    })

    if (dashboardResponse.status !== 200) {
      throw new Error('DASHBOARD_HTTP_' + dashboardResponse.status)
    }

    const dashboard = await dashboardResponse.json()

    if (!dashboard.summary || !Array.isArray(dashboard.riskTimeline)) {
      throw new Error('DASHBOARD_SHAPE_INVALID')
    }

    if (!Array.isArray(dashboard.eventStats)) {
      throw new Error('EVENT_STATS_MISSING')
    }

    if (!Array.isArray(dashboard.recentAlerts)) {
      throw new Error('RECENT_ALERTS_MISSING')
    }

    console.log('DASHBOARD_SMOKE=PASS')
  } finally {
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
