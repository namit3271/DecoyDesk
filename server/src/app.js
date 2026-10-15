const express = require('express')
const crypto = require('crypto')
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const db = require('./db/init')
const { nodeEnv, allowedOrigins } = require('./config')
const authRoutes = require('./routes/auth')
const adminRoutes = require('./routes/admin')
const analystRoutes = require('./routes/analyst')
const workspaceRoutes = require('./routes/workspace')
const eventRoutes = require('./routes/events')
const detectionRoutes = require('./routes/detections')
const riskRoutes = require('./routes/risk')
const policyRoutes = require('./routes/policy')
const alertRoutes = require('./routes/alerts')
const dashboardRoutes = require('./routes/dashboard')
const replayRoutes = require('./routes/replay')
const investigationRoutes = require('./routes/investigation')
const reportRoutes = require('./routes/reports')
const simulatorRoutes = require('./routes/simulator')
const mitreRoutes = require('./routes/mitre')

const app = express()

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: nodeEnv === 'test' ? 10000 : Math.max(30, Number(process.env.API_RATE_LIMIT_PER_MINUTE) || 300),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'API request limit reached. Wait briefly, then retry.' },
})

app.disable('x-powered-by')
app.use(helmet({ referrerPolicy: { policy: 'no-referrer' } }))
app.use((req, res, next) => {
  // API responses include sessions, security evidence and sometimes file bytes.
  // Do not let an intermediary or browser cache those responses.
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('X-Request-Id', crypto.randomUUID())
  next()
})
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true)

      if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true)
      }

      if (
        nodeEnv !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true)
      }

      return callback(new Error('CORS origin not allowed'))
    },
  })
)
// Apply a general API budget before parsing bodies; the authentication router
// also has a tighter dedicated limiter for credential and MFA endpoints.
app.use('/api', apiLimiter)
app.use(express.json({ limit: '100kb' }))

app.use('/api/auth', authRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/analyst', analystRoutes)
app.use('/api/workspace', workspaceRoutes)
app.use('/api/events', eventRoutes)
app.use('/api/detections', detectionRoutes)
app.use('/api/risk', riskRoutes)
app.use('/api/policy', policyRoutes)
app.use('/api/alerts', alertRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/replay', replayRoutes)
app.use('/api/investigation', investigationRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/simulator', simulatorRoutes)
app.use('/api/mitre', mitreRoutes)

app.get('/api/health', (req, res) => {
  const databaseCheck = db.prepare('SELECT 1 AS ok').get()

  res.json({
    status: 'ok',
    message: 'DecoyDesk backend is running',
    database: databaseCheck.ok === 1 ? 'ok' : 'error',
  })
})

app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API endpoint not found' })
})

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)

  if (error.message === 'CORS origin not allowed') {
    return res.status(403).json({ message: 'Request origin is not allowed' })
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request payload is too large' })
  }

  if (error instanceof SyntaxError && 'body' in error) {
    return res
      .status(400)
      .json({ message: 'Request body contains invalid JSON' })
  }

  console.error(error)
  return res.status(500).json({ message: 'Internal server error' })
})

module.exports = app
