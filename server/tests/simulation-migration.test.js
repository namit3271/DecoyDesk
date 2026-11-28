const Database = require('better-sqlite3')
const migrateSimulationSessions = require('../src/db/simulationMigration')

describe('simulation session migration', () => {
  test('adds a default-off marker to existing sessions and can run more than once', () => {
    const db = new Database(':memory:')
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL
      );
      INSERT INTO sessions (id, status) VALUES ('existing-session', 'ACTIVE');
    `)

    try {
      migrateSimulationSessions(db)
      migrateSimulationSessions(db)

      const columns = db.prepare('PRAGMA table_info(sessions)').all()
      expect(columns.some((column) => column.name === 'is_simulation')).toBe(
        true
      )
      expect(
        db
          .prepare('SELECT is_simulation FROM sessions WHERE id = ?')
          .get('existing-session').is_simulation
      ).toBe(0)
    } finally {
      db.close()
    }
  })
})
