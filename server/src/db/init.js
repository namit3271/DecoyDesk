const fs = require('fs')
const path = require('path')
const db = require('./database')
const seedAssets = require('./seedAssets')
const seedDetectionRules = require('./seedDetectionRules')
const seedPolicies = require('./seedPolicies')
const migrateRoleSchema = require('./roleMigration')
const migrateSimulationSessions = require('./simulationMigration')

const schemaPath = path.resolve(__dirname, '../../../database/schema.sql')
const schema = fs.readFileSync(schemaPath, 'utf8')

db.exec(schema)
const rolesMigrated = migrateRoleSchema(db)
if (rolesMigrated) db.exec(schema) // Recreate indexes dropped with the legacy sessions table.
migrateSimulationSessions(db)
seedAssets()
seedDetectionRules()
seedPolicies()

module.exports = db
