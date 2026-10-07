const fs = require('fs')
const path = require('path')
const { createLogger, format, transports } = require('winston')

const logDirectory = path.resolve(__dirname, '../logs')
fs.mkdirSync(logDirectory, { recursive: true })

const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json()
  ),
  transports: [
    new transports.Console(),
    new transports.File({
      dirname: logDirectory,
      filename: 'decoydesk.log',
      maxsize: 1_000_000,
      maxFiles: 3,
    }),
  ],
})

module.exports = logger
