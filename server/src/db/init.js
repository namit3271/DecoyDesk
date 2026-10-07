const fs = require('fs')
const path = require('path')
const db = require('./database')
const seedAssets = require('./seedAssets')
const seedDetectionRules = require('./seedDetectionRules')
const seedPolicies = require('./seedPolicies')

const schemaPath = path.resolve(__dirname, '../../../database/schema.sql')
const schema = fs.readFileSync(schemaPath, 'utf8')

db.exec(schema)
seedAssets()
seedDetectionRules()
seedPolicies()

module.exports = db
