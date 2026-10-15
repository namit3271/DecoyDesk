const db = require('./database')
const { WORKSPACE_ASSET_CATALOG } = require('./workspaceCatalog')

function seedAssets() {
  const assets = WORKSPACE_ASSET_CATALOG.flatMap((item) => {
    const referenceKey = item.referenceKey || item.key
    return [
      {
        id: item.normalId,
        name: item.name,
        type: item.type,
        sensitivity: item.sensitivity,
        workspaceType: 'NORMAL',
        dataReference: 'synthetic://normal/' + referenceKey,
      },
      {
        id: item.decoyId,
        name: item.name,
        type: item.type,
        sensitivity: item.sensitivity,
        workspaceType: 'DECOY',
        dataReference: 'synthetic://decoy/' + referenceKey,
      },
    ]
  })

  const insert = db.prepare(
    'INSERT INTO assets (id, name, type, sensitivity, workspace_type, data_reference) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, sensitivity = excluded.sensitivity, workspace_type = excluded.workspace_type, data_reference = excluded.data_reference, is_active = 1'
  )
  const catalogDecoyIds = new Set(
    WORKSPACE_ASSET_CATALOG.map((item) => item.decoyId)
  )
  const legacyDecoyIds = db
    .prepare(
      "SELECT id FROM assets WHERE workspace_type = 'DECOY' AND is_active = 1"
    )
    .all()
    .map((asset) => asset.id)
    .filter((id) => !catalogDecoyIds.has(id))

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)

  const hasCatalogMigration = db
    .prepare('SELECT name FROM app_migrations WHERE name = ?')
    .get('paired_workspace_catalog_17_v1')

  const seed = db.transaction(() => {
    for (const asset of assets) {
      insert.run(
        asset.id,
        asset.name,
        asset.type,
        asset.sensitivity,
        asset.workspaceType,
        asset.dataReference
      )
    }

    // Keep the 17-file deception catalog coherent. Old standalone decoy rows
    // remain in the database for audit history, but are no longer active files.
    if (!hasCatalogMigration) {
      const deactivate = db.prepare(
        'UPDATE assets SET is_active = 0 WHERE id = ? AND workspace_type = ?'
      )
      for (const id of legacyDecoyIds) deactivate.run(id, 'DECOY')
      db.prepare('INSERT INTO app_migrations (name) VALUES (?)').run(
        'paired_workspace_catalog_17_v1'
      )
    }
  })

  seed()
}

module.exports = seedAssets
