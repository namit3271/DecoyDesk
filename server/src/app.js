const express = require('express')
const cors = require('cors')
const db = require('./db/init')

const app = express()

app.use(cors())
app.use(express.json())

app.get('/api/health', (req, res) => {
  const databaseCheck = db.prepare('SELECT 1 AS ok').get()

  res.json({
    status: 'ok',
    message: 'DecoyDesk backend is running',
    database: databaseCheck.ok === 1 ? 'ok' : 'error',
  })
})

module.exports = app