const crypto = require('crypto')

const nodeEnv = process.env.NODE_ENV || 'development'
const jwtSecret =
  process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')

if (nodeEnv === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured in production')
}

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  sessionIdleTimeoutMinutes:
    Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES) || 60,
  allowedOrigins,
}
