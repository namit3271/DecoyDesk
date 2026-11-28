function migrateSimulationSessions(db) {
  const columns = db.pragma('table_info(sessions)')
  const hasSimulationColumn = columns.some(
    (column) => column.name === 'is_simulation'
  )

  if (hasSimulationColumn) return false

  db.exec(
    'ALTER TABLE sessions ADD COLUMN is_simulation INTEGER NOT NULL DEFAULT 0 CHECK (is_simulation IN (0, 1))'
  )
  return true
}

module.exports = migrateSimulationSessions
