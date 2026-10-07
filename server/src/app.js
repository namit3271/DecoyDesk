const express = require('express')
const cors = require('cors')
const db = require('./db/init')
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

app.use(cors())
app.use(express.json())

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

module.exports = app
