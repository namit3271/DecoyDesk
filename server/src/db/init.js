const fs = require('fs')
const path = require('path')
const db = require('./database')
const seedAssets = require('./seedAssets')

const schemaPath = path.resolve(__dirname, '../../../database/schema.sql')
const schema = fs.readFileSync(schemaPath, 'utf8')

db.exec(schema)
seedAssets()

module.exports = db
