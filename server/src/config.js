const crypto = require('crypto')

const jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex')

module.exports = {
  port: Number(process.env.PORT) || 5000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  sessionIdleTimeoutMinutes: Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES) || 60,
}
