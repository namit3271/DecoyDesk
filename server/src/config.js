const crypto = require('crypto')

const nodeEnv = process.env.NODE_ENV || 'development'
const jwtSecret =
  process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')

if (nodeEnv === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error(
      'JWT_SECRET must be configured with at least 32 characters in production'
    )
  }
}

const totpEncryptionKey =
  process.env.TOTP_ENCRYPTION_KEY ||
  crypto
    .createHash('sha256')
    .update(jwtSecret + ':decoydesk-admin-totp')
    .digest('hex')
const adminMfaSetupKey = process.env.ADMIN_MFA_SETUP_KEY || ''

if (nodeEnv === 'production') {
  if (
    !process.env.TOTP_ENCRYPTION_KEY ||
    process.env.TOTP_ENCRYPTION_KEY.length < 32
  ) {
    throw new Error(
      'TOTP_ENCRYPTION_KEY must be configured with at least 32 characters in production'
    )
  }
  if (!adminMfaSetupKey || adminMfaSetupKey.length < 32) {
    throw new Error(
      'ADMIN_MFA_SETUP_KEY must be configured with at least 32 characters in production'
    )
  }
}

const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

if (nodeEnv === 'production' && configuredOrigins.includes('*')) {
  throw new Error('CORS_ORIGINS must not contain a wildcard in production')
}

// The desktop renderer uses this exact custom origin; extra browser origins
// must be explicitly configured through CORS_ORIGINS.
const allowedOrigins = Array.from(
  new Set(['decoydesk://app', ...configuredOrigins])
)

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  sessionIdleTimeoutMinutes:
    Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES) || 60,
  sessionAbsoluteTimeoutMinutes:
    Number(process.env.SESSION_ABSOLUTE_TIMEOUT_MINUTES) || 480,
  totpEncryptionKey,
  adminMfaSetupKey,
  allowedOrigins,
}
