const path = require('path')
const Database = require('better-sqlite3')

const databaseDirectory = path.resolve(__dirname, '../../../database')
const databasePath = process.env.DECOYDESK_DB_PATH || path.join(databaseDirectory, 'decoydesk.db')

const db = new Database(databasePath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('busy_timeout = 5000')

module.exports = db
