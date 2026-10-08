const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'mitre_' + crypto.randomBytes(6).toString('hex'),
      password,
      role: 'ANALYST',
    })

    const login = await fetch(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user.username, password }),
    }).then((r) => r.json())

    const headers = {
      authorization: 'Bearer ' + login.token,
    }

    const initialResponse = await fetch(baseUrl + '/api/mitre', { headers })
    if (initialResponse.status !== 200) {
      throw new Error('INITIAL_MITRE_HTTP_' + initialResponse.status)
    }

    const initial = await initialResponse.json()
    const initialMap = new Map(
      initial.mappings.map((mapping) => [mapping.techniqueId, mapping])
    )

    if (!initialMap.get('T1078')?.observed) {
      throw new Error('T1078_NOT_OBSERVED')
    }

    const scenario = await fetch(baseUrl + '/api/simulator/run', {
      method: 'POST',
      headers: {
        ...headers,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ scenario: 'SUSPICIOUS_BURST' }),
    })

    if (scenario.status !== 201) {
      throw new Error('SIMULATOR_HTTP_' + scenario.status)
    }

    const response = await fetch(baseUrl + '/api/mitre', { headers })
    if (response.status !== 200) {
      throw new Error('MITRE_HTTP_' + response.status)
    }

    const result = await response.json()
    const mapping = new Map(
      result.mappings.map((item) => [item.techniqueId, item])
    )

    for (const techniqueId of ['T1078', 'T1083', 'T1005', 'T1552.001']) {
      if (!mapping.get(techniqueId)?.observed) {
        throw new Error(techniqueId + '_NOT_OBSERVED')
      }

      if (!mapping.get(techniqueId)?.simulationOnly) {
        throw new Error(techniqueId + '_SAFETY_FLAG_MISSING')
      }
    }

    console.log('MITRE_SMOKE=PASS')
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
