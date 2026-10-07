require('dotenv').config()

const app = require('./app')
const db = require('./db/init')

const PORT = process.env.PORT || 5000
const shutdownTimeoutMs = 5000

const server = app.listen(PORT, () => {
  console.log(`DecoyDesk backend running on port ${PORT}`)
})

let shuttingDown = false

function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true

  console.log(`Shutting down DecoyDesk backend after ${signal}`)

  const timeout = setTimeout(() => {
    db.close()
    process.exit(1)
  }, shutdownTimeoutMs)

  server.close(() => {
    clearTimeout(timeout)
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception', error)
  shutdown('uncaughtException')
})

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection', reason)
  shutdown('unhandledRejection')
})
