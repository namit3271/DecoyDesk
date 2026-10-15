const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')
const {
  generateSecret,
  generateTotpCode,
  verifyTotpCode,
  encryptSecret,
  decryptSecret,
  beginAdminEnrollment,
  createLoginChallenge,
  consumeLoginChallenge,
} = require('../src/services/adminMfaService')

function unique(prefix) {
  return prefix + '_' + crypto.randomBytes(6).toString('hex')
}

describe('Administrator authenticator service', () => {
  test('generates and verifies six-digit time-based codes', () => {
    const secret = generateSecret()
    const timestamp = 1700000000000
    const code = generateTotpCode(secret, timestamp)
    const wrongCode = String((Number(code) + 1) % 1000000).padStart(6, '0')

    expect(secret).toMatch(/^[A-Z2-7]+$/)
    expect(code).toMatch(/^\d{6}$/)
    expect(verifyTotpCode(secret, code, timestamp)).not.toBeNull()
    expect(verifyTotpCode(secret, wrongCode, timestamp, 0)).toBeNull()
    expect(verifyTotpCode(secret, '12AB56', timestamp)).toBeNull()
  })

  test('encrypts the stored secret at rest and can decrypt it for verification', () => {
    const secret = generateSecret()
    const encrypted = encryptSecret(secret)

    expect(encrypted).not.toContain(secret)
    expect(decryptSecret(encrypted)).toBe(secret)
  })

  test('login challenges are hashed at rest, single-use, and expire after five minutes', async () => {
    const user = await createUser({
      username: unique('mfa_admin'),
      password: 'Test_' + crypto.randomBytes(12).toString('hex'),
      role: 'ADMIN',
    })

    try {
      const { secret } = beginAdminEnrollment(user)
      db.prepare(
        'UPDATE admin_mfa SET enabled = 1, last_used_step = 0 WHERE user_id = ?'
      ).run(user.id)

      const challengeToken = createLoginChallenge(user.id)
      const stored = db.prepare(
        'SELECT token_hash, expires_at, consumed_at FROM admin_mfa_challenges WHERE user_id = ?'
      ).get(user.id)

      expect(stored.token_hash).not.toBe(challengeToken)
      expect(stored.consumed_at).toBeNull()
      expect(stored.expires_at).toBeGreaterThan(Date.now())
      expect(stored.expires_at).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1000 + 1000)

      const code = generateTotpCode(secret)
      expect(consumeLoginChallenge(challengeToken, code)).toBe(user.id)
      expect(consumeLoginChallenge(challengeToken, code)).toBeNull()

      const consumed = db.prepare(
        'SELECT consumed_at FROM admin_mfa_challenges WHERE user_id = ?'
      ).get(user.id)
      expect(consumed.consumed_at).toEqual(expect.any(Number))
    } finally {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  })
})

afterAll(() => {
  db.close()
})
