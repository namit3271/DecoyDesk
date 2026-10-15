const crypto = require('crypto')
const db = require('../db/init')
const { totpEncryptionKey } = require('../config')

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const ISSUER = 'DecoyDesk'

function encodeBase32(buffer) {
  let bits = 0
  let value = 0
  let output = ''

  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }

  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return output
}

function decodeBase32(value) {
  const normalized = String(value || '').toUpperCase().replace(/=+$/g, '').replace(/\s/g, '')
  let bits = 0
  let buffer = 0
  const output = []

  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character)
    if (index < 0) throw new Error('Invalid Base32 secret')
    buffer = (buffer << 5) | index
    bits += 5
    if (bits >= 8) {
      output.push((buffer >>> (bits - 8)) & 255)
      bits -= 8
    }
  }

  return Buffer.from(output)
}

function generateSecret() {
  return encodeBase32(crypto.randomBytes(20))
}

function getTotpStep(secret, timestamp = Date.now()) {
  const counter = Math.floor(timestamp / 30000)
  const counterBuffer = Buffer.alloc(8)
  counterBuffer.writeBigUInt64BE(BigInt(counter))
  const digest = crypto.createHmac('sha1', decodeBase32(secret)).update(counterBuffer).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)

  return { step: counter, code: String(binary % 1000000).padStart(6, '0') }
}

function generateTotpCode(secret, timestamp = Date.now()) {
  return getTotpStep(secret, timestamp).code
}

function verifyTotpCode(secret, code, timestamp = Date.now(), window = 1) {
  if (!/^\d{6}$/.test(String(code || ''))) return null
  const currentStep = Math.floor(timestamp / 30000)

  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = getTotpStep(secret, (currentStep + offset) * 30000)
    const left = Buffer.from(candidate.code)
    const right = Buffer.from(String(code))
    if (left.length === right.length && crypto.timingSafeEqual(left, right)) return candidate.step
  }

  return null
}

function encryptionKey() {
  return crypto.createHash('sha256').update(String(totpEncryptionKey)).digest()
}

function encryptSecret(secret) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64')).join('.')
}

function decryptSecret(encryptedValue) {
  const [ivValue, tagValue, payloadValue] = String(encryptedValue).split('.')
  if (!ivValue || !tagValue || !payloadValue) throw new Error('Stored authenticator secret is invalid')
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivValue, 'base64'))
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(payloadValue, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}

function getAdminMfa(userId) {
  return db.prepare(
    'SELECT user_id, secret_encrypted, enabled, last_used_step FROM admin_mfa WHERE user_id = ?'
  ).get(userId)
}

function isAdminMfaEnabled(userId) {
  return getAdminMfa(userId)?.enabled === 1
}

function createOtpAuthUrl(username, secret) {
  const label = encodeURIComponent(ISSUER + ':' + username)
  const params = new URLSearchParams({
    secret,
    issuer: ISSUER,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  })
  return 'otpauth://totp/' + label + '?' + params.toString()
}

function beginAdminEnrollment(user) {
  if (isAdminMfaEnabled(user.id)) throw new Error('ADMIN_MFA_ALREADY_ENABLED')
  const secret = generateSecret()

  db.prepare(
    'INSERT INTO admin_mfa (user_id, secret_encrypted, enabled, last_used_step) ' +
      'VALUES (?, ?, 0, 0) ' +
      'ON CONFLICT(user_id) DO UPDATE SET secret_encrypted = excluded.secret_encrypted, ' +
      'enabled = 0, last_used_step = 0, updated_at = CURRENT_TIMESTAMP'
  ).run(user.id, encryptSecret(secret))

  return { secret, otpauthUrl: createOtpAuthUrl(user.username, secret) }
}

function enableAdminMfa(userId, code) {
  const row = getAdminMfa(userId)
  if (!row || row.enabled === 1) return false

  let secret
  try {
    secret = decryptSecret(row.secret_encrypted)
  } catch {
    return false
  }

  const step = verifyTotpCode(secret, code)
  if (step === null) return false

  const result = db.prepare(
    'UPDATE admin_mfa SET enabled = 1, last_used_step = ?, updated_at = CURRENT_TIMESTAMP ' +
      'WHERE user_id = ? AND enabled = 0'
  ).run(step, userId)

  return result.changes === 1
}

function createLoginChallenge(userId) {
  const challengeToken = crypto.randomBytes(32).toString('base64url')
  const tokenHash = crypto.createHash('sha256').update(challengeToken).digest('hex')
  const now = Date.now()

  db.prepare('DELETE FROM admin_mfa_challenges WHERE expires_at <= ? OR consumed_at IS NOT NULL').run(now)
  db.prepare(
    'INSERT INTO admin_mfa_challenges (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
  ).run(tokenHash, userId, now + 5 * 60 * 1000)

  return challengeToken
}

function consumeLoginChallenge(challengeToken, code) {
  if (typeof challengeToken !== 'string' || challengeToken.length < 32) return null

  const tokenHash = crypto.createHash('sha256').update(challengeToken).digest('hex')
  const now = Date.now()
  const challenge = db.prepare(
    'SELECT token_hash, user_id FROM admin_mfa_challenges ' +
      'WHERE token_hash = ? AND expires_at > ? AND consumed_at IS NULL'
  ).get(tokenHash, now)

  if (!challenge) return null
  const mfa = getAdminMfa(challenge.user_id)
  if (!mfa || mfa.enabled !== 1) return null

  let secret
  try {
    secret = decryptSecret(mfa.secret_encrypted)
  } catch {
    return null
  }

  const step = verifyTotpCode(secret, code)
  if (step === null || step <= mfa.last_used_step) return null

  const consumeTransaction = db.transaction(() => {
    const challengeUpdate = db.prepare(
      'UPDATE admin_mfa_challenges SET consumed_at = ? ' +
        'WHERE token_hash = ? AND user_id = ? AND expires_at > ? AND consumed_at IS NULL'
    ).run(now, tokenHash, challenge.user_id, now)

    if (challengeUpdate.changes !== 1) return false

    const mfaUpdate = db.prepare(
      'UPDATE admin_mfa SET last_used_step = ?, updated_at = CURRENT_TIMESTAMP ' +
        'WHERE user_id = ? AND enabled = 1 AND last_used_step < ?'
    ).run(step, challenge.user_id, step)

    if (mfaUpdate.changes !== 1) throw new Error('TOTP_CODE_ALREADY_USED')
    return true
  })

  try {
    return consumeTransaction() ? challenge.user_id : null
  } catch {
    return null
  }
}

module.exports = {
  generateSecret,
  generateTotpCode,
  verifyTotpCode,
  encryptSecret,
  decryptSecret,
  getAdminMfa,
  isAdminMfaEnabled,
  beginAdminEnrollment,
  enableAdminMfa,
  createLoginChallenge,
  consumeLoginChallenge,
}
