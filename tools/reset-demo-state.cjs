const db = require('../server/src/db/init')

const demoUsers = new Set(['admin123', 'analyst123', 'user123'])

const transaction = db.transaction(() => {
  db.prepare('DELETE FROM audit_logs').run()
  db.prepare('DELETE FROM sessions').run()
  db.prepare(
    "DELETE FROM users WHERE username NOT IN ('admin123', 'analyst123', 'user123')"
  ).run()
  db.prepare(
    "DELETE FROM detection_rules WHERE name LIKE 'WOW_TEST_%'"
  ).run()
})

transaction()

const users = db.prepare(
  'SELECT id, username, role, is_active FROM users ORDER BY username'
).all()

for (const user of users) {
  if (!demoUsers.has(user.username)) {
    throw new Error('Unexpected account remained after demo reset: ' + user.username)
  }
}

const telemetry = {
  sessions: db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count,
  events: db.prepare('SELECT COUNT(*) AS count FROM events').get().count,
  detections: db.prepare('SELECT COUNT(*) AS count FROM detections').get().count,
  alerts: db.prepare('SELECT COUNT(*) AS count FROM alerts').get().count,
  auditLogs: db.prepare('SELECT COUNT(*) AS count FROM audit_logs').get().count,
  wowRules: db.prepare(
    "SELECT COUNT(*) AS count FROM detection_rules WHERE name LIKE 'WOW_TEST_%'"
  ).get().count,
}

console.log('DEMO_USERS=' + JSON.stringify(users))
console.log('DEMO_TELEMETRY=' + JSON.stringify(telemetry))

if (
  telemetry.sessions !== 0 ||
  telemetry.events !== 0 ||
  telemetry.detections !== 0 ||
  telemetry.alerts !== 0 ||
  telemetry.auditLogs !== 0 ||
  telemetry.wowRules !== 0
) {
  throw new Error('Demo state reset did not clear synthetic telemetry completely')
}

console.log('DEMO_RESET=PASS')
db.close()
