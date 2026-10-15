const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(baseUrl, username, password) {
  const response = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  return {
    status: response.status,
    data: await response.json(),
  }
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const suffix = crypto.randomBytes(6).toString('hex')
  const cleanPassword = 'Clean_' + crypto.randomBytes(12).toString('hex')
  const contextPassword = 'Context_' + crypto.randomBytes(12).toString('hex')

  let cleanUser
  let contextUser

  try {
    cleanUser = await createUser({
      username: 'risk_clean_' + suffix,
      password: cleanPassword,
      role: 'ADMIN',
    })

    contextUser = await createUser({
      username: 'risk_context_' + suffix,
      password: contextPassword,
      role: 'ADMIN',
    })

    const cleanLogin = await login(baseUrl, cleanUser.username, cleanPassword)
    if (cleanLogin.status !== 200) {
      throw new Error('CLEAN_LOGIN_HTTP_' + cleanLogin.status)
    }

    const firstFailure = await login(
      baseUrl,
      contextUser.username,
      contextPassword + '_wrong'
    )
    const secondFailure = await login(
      baseUrl,
      contextUser.username,
      contextPassword + '_wrong_again'
    )

    if (firstFailure.status !== 401 || secondFailure.status !== 401) {
      throw new Error('FAILED_LOGIN_CONTEXT_NOT_RECORDED')
    }

    const contextualLogin = await login(
      baseUrl,
      contextUser.username,
      contextPassword
    )

    if (contextualLogin.status !== 200) {
      throw new Error('CONTEXT_LOGIN_HTTP_' + contextualLogin.status)
    }

    if (!Array.isArray(contextualLogin.data.session.reasons)) {
      throw new Error('RISK_REASONS_MISSING')
    }

    if (contextualLogin.data.session.riskScore <= cleanLogin.data.session.riskScore) {
      throw new Error('CONTEXT_RISK_DID_NOT_INCREASE')
    }

    const assessment = db.prepare(
      "SELECT risk_score, risk_level, reasons_json FROM risk_assessments WHERE session_id = ? AND stage = 'INITIAL'"
    ).get(contextualLogin.data.session.id)

    if (!assessment) {
      throw new Error('RISK_ASSESSMENT_NOT_PERSISTED')
    }

    const reasons = JSON.parse(assessment.reasons_json)
    const failedSignal = reasons.find(
      (reason) => reason.signal === 'RECENT_FAILED_LOGINS'
    )

    if (!failedSignal || failedSignal.evidence < 2) {
      throw new Error('FAILED_LOGIN_SIGNAL_MISSING')
    }

    console.log('RISK_SMOKE=PASS')
  } finally {
    if (cleanUser) {
      db.prepare('DELETE FROM users WHERE id = ?').run(cleanUser.id)
    }
    if (contextUser) {
      db.prepare('DELETE FROM users WHERE id = ?').run(contextUser.id)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
