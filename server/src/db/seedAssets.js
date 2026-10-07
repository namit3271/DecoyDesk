const db = require('./database')

function seedAssets() {
  const assets = [
    {
      id: 'asset-payroll-normal',
      name: 'Payroll.xlsx',
      type: 'SPREADSHEET',
      sensitivity: 'HIGH',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/payroll',
    },
    {
      id: 'asset-payroll-decoy',
      name: 'Payroll.xlsx',
      type: 'SPREADSHEET',
      sensitivity: 'HIGH',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/payroll',
    },
    {
      id: 'asset-employees-normal',
      name: 'Employee_List.xlsx',
      type: 'SPREADSHEET',
      sensitivity: 'MEDIUM',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/employee-list',
    },
    {
      id: 'asset-employees-decoy',
      name: 'Employee_List.xlsx',
      type: 'SPREADSHEET',
      sensitivity: 'MEDIUM',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/employee-list',
    },
    {
      id: 'asset-financial-normal',
      name: 'Financial_Report.pdf',
      type: 'PDF',
      sensitivity: 'CRITICAL',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/financial-report',
    },
    {
      id: 'asset-financial-decoy',
      name: 'Financial_Report.pdf',
      type: 'PDF',
      sensitivity: 'CRITICAL',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/financial-report',
    },
    {
      id: 'asset-project-normal',
      name: 'Project_Report.pdf',
      type: 'PDF',
      sensitivity: 'MEDIUM',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/project-report',
    },
    {
      id: 'asset-project-decoy',
      name: 'Project_Report.pdf',
      type: 'PDF',
      sensitivity: 'MEDIUM',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/project-report',
    },
    {
      id: 'asset-credentials-normal',
      name: 'Credentials.txt',
      type: 'TEXT',
      sensitivity: 'CRITICAL',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/credentials',
    },
    {
      id: 'asset-credentials-decoy',
      name: 'Credentials.txt',
      type: 'TEXT',
      sensitivity: 'CRITICAL',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/credentials',
    },
    {
      id: 'asset-backup-normal',
      name: 'Backup_Documents.zip',
      type: 'ARCHIVE',
      sensitivity: 'HIGH',
      workspaceType: 'NORMAL',
      dataReference: 'synthetic://normal/backup-documents',
    },
    {
      id: 'asset-backup-decoy',
      name: 'Backup_Documents.zip',
      type: 'ARCHIVE',
      sensitivity: 'HIGH',
      workspaceType: 'DECOY',
      dataReference: 'synthetic://decoy/backup-documents',
    },
  ]

  const insert = db.prepare(
    'INSERT OR IGNORE INTO assets (id, name, type, sensitivity, workspace_type, data_reference) VALUES (?, ?, ?, ?, ?, ?)'
  )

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
  })

  seed()
}

module.exports = seedAssets
