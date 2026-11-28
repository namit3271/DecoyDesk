function migrateRoleSchema(db) {
  const tableSql = (name) =>
    db
      .prepare(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?"
      )
      .get(name)?.sql || ''

  const hasLegacyRoleConstraint =
    /\bANALYST\b/i.test(tableSql('users')) ||
    /\bANALYST\b/i.test(tableSql('sessions'))

  if (!hasLegacyRoleConstraint) return false

  const foreignKeysWereEnabled =
    db.pragma('foreign_keys', { simple: true }) === 1
  const hasSimulationColumn = db
    .pragma('table_info(sessions)')
    .some((column) => column.name === 'is_simulation')
  const simulationColumn = hasSimulationColumn ? 'is_simulation' : '0'
  if (foreignKeysWereEnabled) db.pragma('foreign_keys = OFF')

  try {
    const migrate = db.transaction(() => {
      db.exec(`
        DROP TABLE IF EXISTS users_role_migration;
        DROP TABLE IF EXISTS sessions_role_migration;

        CREATE TABLE users_role_migration (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('ADMIN', 'USER')),
          is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE sessions_role_migration (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('ADMIN', 'USER')),
          risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
          risk_level TEXT NOT NULL DEFAULT 'LOW'
            CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
          mode TEXT NOT NULL DEFAULT 'NORMAL'
            CHECK (mode IN ('NORMAL', 'MONITORED', 'DECEPTION')),
          status TEXT NOT NULL DEFAULT 'ACTIVE'
            CHECK (status IN ('ACTIVE', 'ENDED')),
          ip_address TEXT,
          user_agent TEXT,
          started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          ended_at TEXT,
          last_activity_at TEXT,
          is_simulation INTEGER NOT NULL DEFAULT 0 CHECK (is_simulation IN (0, 1)),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        INSERT INTO users_role_migration
          (id, username, password_hash, role, is_active, created_at, updated_at)
        SELECT id, username, password_hash,
          CASE WHEN role = 'ANALYST' THEN 'ADMIN' ELSE role END,
          is_active, created_at, updated_at
        FROM users;

        INSERT INTO sessions_role_migration
          (id, user_id, role, risk_score, risk_level, mode, status, ip_address,
           user_agent, started_at, ended_at, last_activity_at, is_simulation)
        SELECT id, user_id,
          CASE WHEN role = 'ANALYST' THEN 'ADMIN' ELSE role END,
          risk_score, risk_level, mode, status, ip_address, user_agent,
          started_at, ended_at, last_activity_at, ${simulationColumn}
        FROM sessions;

        DROP TABLE sessions;
        DROP TABLE users;
        ALTER TABLE users_role_migration RENAME TO users;
        ALTER TABLE sessions_role_migration RENAME TO sessions;
      `)
    })

    migrate()
  } finally {
    if (foreignKeysWereEnabled) db.pragma('foreign_keys = ON')
  }

  const violations = db.pragma('foreign_key_check')
  if (violations.length) {
    throw new Error(
      'Two-role migration completed with foreign-key violations: ' +
        JSON.stringify(violations.slice(0, 5))
    )
  }

  return true
}

module.exports = migrateRoleSchema
