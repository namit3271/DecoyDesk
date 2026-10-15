const db = require('../db/init')
const { WORKSPACE_ASSET_CATALOG } = require('../db/workspaceCatalog')

function getSession(sessionId) {
  return db
    .prepare(
      "SELECT id, role, risk_score, risk_level, mode, status FROM sessions WHERE id = ? AND status = 'ACTIVE'"
    )
    .get(sessionId)
}

function getWorkspaceType(session) {
  return session.mode === 'DECEPTION' ? 'DECOY' : 'NORMAL'
}

function getCatalogEntryByPublicId(assetId) {
  return WORKSPACE_ASSET_CATALOG.find((item) => item.normalId === assetId)
}

function getCatalogEntryForAsset(asset) {
  if (!asset) return null
  return (
    WORKSPACE_ASSET_CATALOG.find(
      (item) =>
        item.normalId === asset.id ||
        item.decoyId === asset.id ||
        (item.name === asset.name && item.type === asset.type)
    ) || null
  )
}

function getPublicAssetId(asset) {
  return getCatalogEntryForAsset(asset)?.normalId || asset.id
}

function getCatalogAsset(assetId, workspaceType) {
  return db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE id = ? AND workspace_type = ? AND is_active = 1'
    )
    .get(assetId, workspaceType)
}

function getUserCatalogAssets(workspaceType) {
  const assets = []
  for (const item of WORKSPACE_ASSET_CATALOG) {
    const normalAsset = getCatalogAsset(item.normalId, 'NORMAL')
    const activeAsset = getCatalogAsset(
      workspaceType === 'DECOY' ? item.decoyId : item.normalId,
      workspaceType
    )
    if (!normalAsset || !activeAsset) continue
    assets.push({
      ...activeAsset,
      id: item.normalId,
      name: normalAsset.name,
      type: normalAsset.type,
      sensitivity: normalAsset.sensitivity,
      created_at: normalAsset.created_at,
      folder: getAssetFolder(normalAsset),
    })
  }
  return assets.sort((left, right) => left.name.localeCompare(right.name))
}

function sanitizeAssetForUser(asset) {
  const catalogEntry = getCatalogEntryForAsset(asset)
  const publicAsset = catalogEntry
    ? getCatalogAsset(catalogEntry.normalId, 'NORMAL') || asset
    : asset

  return {
    id: catalogEntry?.normalId || getPublicAssetId(asset),
    name: publicAsset.name,
    type: publicAsset.type,
    folder: asset.folder || getAssetFolder(publicAsset),
    created_at: publicAsset.created_at,
  }
}

function sanitizeWorkspaceForUser(workspace) {
  return {
    title: 'My Workspace',
    assets: workspace.assets.map(sanitizeAssetForUser),
  }
}

function getWorkspace(sessionId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)
  const assets =
    session.role === 'USER'
      ? getUserCatalogAssets(workspaceType)
      : db
          .prepare(
            'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE workspace_type = ? AND is_active = 1 ORDER BY name'
          )
          .all(workspaceType)
          .map((asset) => ({
            ...asset,
            folder: getAssetFolder(asset),
          }))

  return {
    workspaceType,
    session: {
      id: session.id,
      riskScore: session.risk_score,
      riskLevel: session.risk_level,
      mode: session.mode,
    },
    banner:
      session.mode === 'DECEPTION'
        ? 'Controlled deception mode is active for this session.'
        : session.mode === 'MONITORED'
          ? 'Enhanced monitoring is active for this session.'
          : 'Standard synthetic workspace is active.',
    safety:
      'All files and content in this workspace are synthetic application data. No real operating-system files are modified.',
    assets,
  }
}

function getAssetForSession(sessionId, assetId) {
  const session = getSession(sessionId)

  if (!session) return null

  const workspaceType = getWorkspaceType(session)

  if (session.role === 'USER') {
    const catalogEntry = getCatalogEntryByPublicId(assetId)
    if (!catalogEntry) return null
    const backingId =
      workspaceType === 'DECOY' ? catalogEntry.decoyId : catalogEntry.normalId
    return getCatalogAsset(backingId, workspaceType)
  }

  return db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE id = ? AND workspace_type = ? AND is_active = 1'
    )
    .get(assetId, workspaceType)
}

function getEquivalentAsset(assetName, assetType, workspaceType) {
  const catalogEntry = WORKSPACE_ASSET_CATALOG.find(
    (item) => item.name === assetName && item.type === assetType
  )

  if (catalogEntry) {
    return getCatalogAsset(
      workspaceType === 'DECOY' ? catalogEntry.decoyId : catalogEntry.normalId,
      workspaceType
    )
  }

  return db
    .prepare(
      'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE name = ? AND type = ? AND workspace_type = ? AND is_active = 1 LIMIT 1'
    )
    .get(assetName, assetType, workspaceType)
}

function getAssetFolder(asset) {
  const name = String(asset?.name || '').toLowerCase()

  if (name.includes('payroll') || name.includes('financial') || name.includes('budget')) return 'Finance'
  if (name.includes('employee')) return 'People'
  if (name.includes('project') || name.includes('timeline')) return 'Projects'
  if (name.includes('contract') || name.includes('compliance')) return 'Legal & Compliance'
  if (name.includes('network') || name.includes('inventory') || name.includes('api_configuration') || name.includes('access_log')) return 'IT Operations'
  if (name.includes('credential') || name.includes('backup')) return 'Security'
  if (name.includes('vendor')) return 'Procurement'
  if (name.includes('incident')) return 'Operations'
  return 'General'
}

function searchWorkspaceAssets(sessionId, query = '') {
  const session = getSession(sessionId)
  if (!session) return null

  const workspaceType = getWorkspaceType(session)
  const assets =
    session.role === 'USER'
      ? getUserCatalogAssets(workspaceType)
      : db
          .prepare(
            'SELECT id, name, type, sensitivity, workspace_type, data_reference, created_at FROM assets WHERE workspace_type = ? AND is_active = 1 ORDER BY name'
          )
          .all(workspaceType)

  const normalized = query.trim().toLowerCase()
  const results = normalized
    ? assets.filter((asset) =>
        [asset.name, asset.type, asset.sensitivity, getAssetFolder(asset)]
          .join(' ')
          .toLowerCase()
          .includes(normalized)
      )
    : assets

  return results.map((asset) => ({
    ...asset,
    folder: getAssetFolder(asset),
  }))
}

function buildDownloadContent(preview) {
  if (!preview) return ''

  if (preview.format === 'SPREADSHEET') {
    return [
      preview.columns.join(','),
      ...preview.rows.map((row) =>
        row
          .map((cell) => '"' + String(cell).replace(/"/g, '""') + '"')
          .join(',')
      ),
    ].join('\n')
  }

  if (preview.format === 'DOCUMENT') {
    const parts = [preview.title || '']
    for (const [key, value] of Object.entries(preview.metadata || {})) {
      parts.push(key + ': ' + value)
    }
    for (const section of preview.sections || []) {
      parts.push(section.heading || '', section.text || '', ...(section.paragraphs || []))
    }
    parts.push(...(preview.paragraphs || []))
    if (preview.columns?.length) {
      parts.push(preview.columns.join(' | '))
      for (const row of preview.rows || []) parts.push(row.join(' | '))
    }
    return parts.filter(Boolean).join('\n\n')
  }

  if (preview.format === 'PRESENTATION') {
    return (preview.slides || []).map((slide, index) =>
      ['Slide ' + (index + 1) + ': ' + slide.title, ...(slide.bullets || [])].join('\n')
    ).join('\n\n')
  }

  if (preview.format === 'TEXT') {
    return preview.content || ''
  }

  return ['Archive manifest', '', ...(preview.entries || [])].join('\n')
}

function sanitizePreviewForUser(preview) {
  if (!preview) return preview

  const sanitized = {
    ...preview,
  }

  delete sanitized.banner

  if (sanitized.title) {
    sanitized.title = sanitized.title.replace(/\s*\(Simulated\)/i, '')
  }

  if (sanitized.rows) {
    sanitized.rows = sanitized.rows.map((row) =>
      row.map((cell) =>
        String(cell)
          .replace(/TRAP/gi, 'Active')
          .replace(/MONITORED/gi, 'Pending')
          .replace(/SYNTHETIC/gi, 'Verified')
      )
    )
  }

  if (sanitized.paragraphs) {
    sanitized.paragraphs = sanitized.paragraphs.map((paragraph) =>
      String(paragraph)
        .replace(/intentionally synthetic/gi, 'restricted internal')
        .replace(/fabricated/gi, 'confidential')
        .replace(/controlled deception/gi, 'controlled review')
    )
  }

  if (sanitized.content) {
    sanitized.content = sanitized.content
      .replace(/finance_demo/gi, 'finance_user')
      .replace(/DECOY_ONLY/gi, 'internal_access')
      .replace(/synthetic:\/\/trap/gi, 'internal://finance')
      .replace(/MONITORED/gi, 'ACTIVE')
      .replace(/TRAINING/gi, 'ACTIVE')
  }

  if (sanitized.entries) {
    sanitized.entries = sanitized.entries.map((entry) =>
      String(entry)
        .replace(/^trap-/i, 'finance-')
        .replace(/^decoy-/i, 'archive-')
        .replace(/^monitoring-/i, 'review-')
    )
  }

  if (sanitized.sections) {
    sanitized.sections = sanitized.sections.map((section) => ({
      ...section,
      heading: section.heading ? String(section.heading).replace(/TRAP|MONITORED|SYNTHETIC/gi, 'Reviewed') : section.heading,
      text: section.text ? String(section.text).replace(/TRAP|MONITORED|SYNTHETIC/gi, 'Reviewed') : section.text,
      paragraphs: (section.paragraphs || []).map((paragraph) =>
        String(paragraph).replace(/TRAP|MONITORED|SYNTHETIC/gi, 'Reviewed')
      ),
    }))
  }

  if (sanitized.slides) {
    sanitized.slides = sanitized.slides.map((slide) => ({
      ...slide,
      title: String(slide.title || '').replace(/TRAP|MONITORED|SYNTHETIC/gi, 'Reviewed'),
      bullets: (slide.bullets || []).map((bullet) =>
        String(bullet).replace(/TRAP|MONITORED|SYNTHETIC/gi, 'Reviewed')
      ),
    }))
  }

  return sanitized
}

const CATALOG_PREVIEWS = {
  'Payroll.xlsx': {
    format: 'SPREADSHEET',
    title: 'Monthly Payroll Register',
    subtitle: 'Payroll close • September 2026',
    metadata: { Department: 'People Operations', Currency: 'INR', Status: 'Approved for processing' },
    columns: ['Employee ID', 'Employee', 'Department', 'Pay Period', 'Gross Pay', 'Deductions', 'Net Pay', 'Status'],
    normal: [
      ['EMP-104', 'Aarav Shah', 'Finance', 'Sep-2026', '₹82,000', '₹7,200', '₹74,800', 'Processed'],
      ['EMP-205', 'Meera Kapoor', 'Operations', 'Sep-2026', '₹71,500', '₹5,920', '₹65,580', 'Processed'],
      ['EMP-311', 'Ishaan Rao', 'Engineering', 'Sep-2026', '₹96,200', '₹9,840', '₹86,360', 'Processed'],
      ['EMP-128', 'Riya Malhotra', 'Customer Support', 'Sep-2026', '₹58,700', '₹4,650', '₹54,050', 'Processed'],
      ['EMP-244', 'Kabir Sethi', 'IT Operations', 'Sep-2026', '₹88,400', '₹8,110', '₹80,290', 'Processed'],
      ['EMP-390', 'Ananya Iyer', 'Product', 'Sep-2026', '₹1,08,500', '₹12,460', '₹96,040', 'On hold'],
      ['EMP-176', 'Devika Rao', 'Finance', 'Sep-2026', '₹76,300', '₹6,540', '₹69,760', 'Processed'],
      ['EMP-418', 'Nikhil Bansal', 'Engineering', 'Sep-2026', '₹91,750', '₹8,920', '₹82,830', 'Adjustment pending'],
    ],
    decoy: [
      ['EMP-104', 'Aarav Shah', 'Finance', 'Sep-2026', '₹84,200', '₹7,420', '₹76,780', 'Processed'],
      ['EMP-205', 'Meera Kapoor', 'Operations', 'Sep-2026', '₹73,100', '₹6,120', '₹66,980', 'Processed'],
      ['EMP-311', 'Ishaan Rao', 'Engineering', 'Sep-2026', '₹92,600', '₹9,340', '₹83,260', 'Processed'],
      ['EMP-128', 'Riya Malhotra', 'Customer Support', 'Sep-2026', '₹59,700', '₹4,730', '₹54,970', 'Processed'],
      ['EMP-244', 'Kabir Sethi', 'IT Operations', 'Sep-2026', '₹86,400', '₹7,910', '₹78,490', 'Processed'],
      ['EMP-390', 'Ananya Iyer', 'Product', 'Sep-2026', '₹1,06,500', '₹12,100', '₹94,400', 'Review pending'],
      ['EMP-176', 'Devika Rao', 'Finance', 'Sep-2026', '₹77,300', '₹6,640', '₹70,660', 'Processed'],
      ['EMP-418', 'Nikhil Bansal', 'Engineering', 'Sep-2026', '₹89,750', '₹8,620', '₹81,130', 'Adjustment pending'],
    ],
  },
  'Employee_List.xlsx': {
    format: 'SPREADSHEET',
    title: 'Employee Directory',
    subtitle: 'People Operations • Current headcount',
    metadata: { Owner: 'People Operations', LastReviewed: '09 Oct 2026', Records: 'Active and leave status' },
    columns: ['Employee ID', 'Employee', 'Department', 'Office', 'Job Title', 'Manager', 'Status'],
    normal: [
      ['EMP-104', 'Aarav Shah', 'Finance', 'Delhi', 'Finance Analyst', 'S. Khanna', 'Active'],
      ['EMP-205', 'Meera Kapoor', 'Operations', 'Noida', 'Operations Lead', 'R. Menon', 'Active'],
      ['EMP-311', 'Ishaan Rao', 'Engineering', 'Ghaziabad', 'Software Engineer', 'P. Nair', 'Active'],
      ['EMP-128', 'Riya Malhotra', 'Customer Support', 'Noida', 'Support Specialist', 'A. Sood', 'Active'],
      ['EMP-244', 'Kabir Sethi', 'IT Operations', 'Delhi', 'Systems Administrator', 'V. Rao', 'Active'],
      ['EMP-390', 'Ananya Iyer', 'Product', 'Noida', 'Product Analyst', 'M. Das', 'On leave'],
      ['EMP-176', 'Devika Rao', 'Finance', 'Delhi', 'Accounts Associate', 'S. Khanna', 'Active'],
      ['EMP-418', 'Nikhil Bansal', 'Engineering', 'Ghaziabad', 'QA Engineer', 'P. Nair', 'Probation'],
    ],
    decoy: [
      ['EMP-104', 'Aarav Shah', 'Finance', 'Noida', 'Finance Analyst', 'S. Khanna', 'Active'],
      ['EMP-205', 'Meera Kapoor', 'Operations', 'Delhi', 'Operations Lead', 'R. Menon', 'Active'],
      ['EMP-311', 'Ishaan Rao', 'Engineering', 'Ghaziabad', 'Software Engineer', 'P. Nair', 'Active'],
      ['EMP-128', 'Riya Malhotra', 'Customer Support', 'Delhi', 'Support Specialist', 'A. Sood', 'Active'],
      ['EMP-244', 'Kabir Sethi', 'IT Operations', 'Noida', 'Systems Administrator', 'V. Rao', 'Active'],
      ['EMP-390', 'Ananya Iyer', 'Product', 'Noida', 'Product Analyst', 'M. Das', 'Active'],
      ['EMP-176', 'Devika Rao', 'Finance', 'Delhi', 'Accounts Associate', 'S. Khanna', 'On leave'],
      ['EMP-418', 'Nikhil Bansal', 'Engineering', 'Ghaziabad', 'QA Engineer', 'P. Nair', 'Probation'],
    ],
  },
  'Quarterly_Budget.xlsx': {
    format: 'SPREADSHEET',
    title: 'Quarterly Cost Centre Budget',
    subtitle: 'Q3 FY2026 • Budget vs actuals',
    metadata: { Owner: 'Finance Operations', Currency: 'INR', CloseStatus: 'Month-end reconciliation complete' },
    columns: ['Cost Centre', 'Department', 'Quarter', 'Planned Budget', 'Actual Spend', 'Variance', 'Review Status'],
    normal: [
      ['FIN-02', 'Finance', 'Q3 FY26', '₹18,50,000', '₹17,92,000', '-₹58,000', 'Within budget'],
      ['OPS-04', 'Operations', 'Q3 FY26', '₹12,20,000', '₹11,86,500', '-₹33,500', 'Within budget'],
      ['ENG-07', 'Engineering', 'Q3 FY26', '₹22,00,000', '₹21,14,000', '-₹86,000', 'Within budget'],
      ['CS-03', 'Customer Support', 'Q3 FY26', '₹8,40,000', '₹8,57,300', '₹17,300', 'Review variance'],
      ['PRD-06', 'Product', 'Q3 FY26', '₹14,75,000', '₹14,19,800', '-₹55,200', 'Within budget'],
      ['IT-08', 'IT Operations', 'Q3 FY26', '₹9,60,000', '₹9,88,400', '₹28,400', 'Review variance'],
      ['HR-01', 'People Operations', 'Q3 FY26', '₹6,25,000', '₹6,08,700', '-₹16,300', 'Within budget'],
    ],
    decoy: [
      ['FIN-02', 'Finance', 'Q3 FY26', '₹19,10,000', '₹18,82,000', '-₹28,000', 'Within budget'],
      ['OPS-04', 'Operations', 'Q3 FY26', '₹12,80,000', '₹12,41,500', '-₹38,500', 'Within budget'],
      ['ENG-07', 'Engineering', 'Q3 FY26', '₹21,40,000', '₹20,94,000', '-₹46,000', 'Within budget'],
      ['CS-03', 'Customer Support', 'Q3 FY26', '₹8,10,000', '₹8,42,300', '₹32,300', 'Review variance'],
      ['PRD-06', 'Product', 'Q3 FY26', '₹14,25,000', '₹14,29,800', '₹4,800', 'Within budget'],
      ['IT-08', 'IT Operations', 'Q3 FY26', '₹9,20,000', '₹9,72,400', '₹52,400', 'Review variance'],
      ['HR-01', 'People Operations', 'Q3 FY26', '₹6,55,000', '₹6,30,700', '-₹24,300', 'Within budget'],
    ],
  },
  'Vendor_List.xlsx': {
    format: 'SPREADSHEET',
    title: 'Approved Vendor Register',
    subtitle: 'Procurement • Renewal tracking',
    metadata: { Owner: 'Procurement', ReviewCycle: 'Quarterly', LastReviewed: '30 Sep 2026' },
    columns: ['Vendor ID', 'Vendor', 'Service', 'Business Owner', 'Renewal Date', 'Annual Value', 'Status'],
    normal: [
      ['VEN-014', 'Northstar Supplies', 'Equipment', 'M. Tandon', '2026-12-15', '₹18,40,000', 'Active'],
      ['VEN-027', 'Blue Peak Systems', 'IT support', 'K. Dutta', '2027-02-01', '₹9,75,000', 'Review due'],
      ['VEN-032', 'Cedarline Services', 'Facilities', 'S. Jain', '2027-03-20', '₹6,20,000', 'Active'],
      ['VEN-041', 'Meridian Office Co.', 'Office supplies', 'R. Kapoor', '2027-01-31', '₹3,80,000', 'Active'],
      ['VEN-053', 'Westbridge Cloud', 'Cloud hosting', 'A. Verma', '2026-11-30', '₹14,25,000', 'Notice due'],
      ['VEN-066', 'Granite Secure', 'Security audit', 'P. Thomas', '2027-04-14', '₹7,90,000', 'Active'],
      ['VEN-071', 'Everline Logistics', 'Courier services', 'N. Bhatia', '2027-05-01', '₹2,65,000', 'Active'],
    ],
    decoy: [
      ['VEN-014', 'Northstar Supplies', 'Equipment', 'M. Tandon', '2027-01-15', '₹19,10,000', 'Active'],
      ['VEN-027', 'Blue Peak Systems', 'Cloud services', 'K. Dutta', '2027-02-10', '₹10,25,000', 'Active'],
      ['VEN-032', 'Cedarline Services', 'Facilities', 'S. Jain', '2027-04-20', '₹6,60,000', 'Review due'],
      ['VEN-041', 'Meridian Office Co.', 'Office supplies', 'R. Kapoor', '2027-02-15', '₹4,20,000', 'Active'],
      ['VEN-053', 'Westbridge Cloud', 'Cloud hosting', 'A. Verma', '2026-12-15', '₹15,25,000', 'Notice due'],
      ['VEN-066', 'Granite Secure', 'Security audit', 'P. Thomas', '2027-05-14', '₹8,20,000', 'Active'],
      ['VEN-071', 'Everline Logistics', 'Courier services', 'N. Bhatia', '2027-05-21', '₹2,95,000', 'Active'],
    ],
  },
  'System_Inventory.xlsx': {
    format: 'SPREADSHEET',
    title: 'IT Asset Inventory',
    subtitle: 'Infrastructure Operations • Audit register',
    metadata: { Owner: 'IT Operations', SnapshotDate: '12 Oct 2026', Sites: 'Delhi, Noida, Ghaziabad' },
    columns: ['Asset Tag', 'Device', 'Site', 'Assigned Team', 'Last Audit', 'Warranty End', 'Status'],
    normal: [
      ['IT-2204', 'Build server', 'Noida', 'Platform', '2026-09-08', '2027-03-31', 'In service'],
      ['IT-2218', 'File server', 'Delhi', 'Infrastructure', '2026-09-11', '2027-05-15', 'In service'],
      ['IT-2241', 'Backup node', 'Ghaziabad', 'Platform', '2026-09-12', '2026-12-20', 'Maintenance'],
      ['IT-2250', 'VPN gateway', 'Delhi', 'Network', '2026-09-18', '2027-08-01', 'In service'],
      ['IT-2282', 'QA runner', 'Noida', 'Quality Engineering', '2026-09-20', '2027-01-30', 'In service'],
      ['IT-2291', 'Archive NAS', 'Ghaziabad', 'Infrastructure', '2026-09-22', '2026-11-15', 'Warranty review'],
      ['IT-2310', 'Monitoring node', 'Delhi', 'Platform', '2026-09-25', '2027-09-09', 'In service'],
    ],
    decoy: [
      ['IT-2204', 'Build server', 'Delhi', 'Platform', '2026-09-10', '2027-04-15', 'In service'],
      ['IT-2218', 'File server', 'Noida', 'Infrastructure', '2026-09-05', '2027-06-15', 'Maintenance'],
      ['IT-2241', 'Backup node', 'Ghaziabad', 'Platform', '2026-09-14', '2027-01-20', 'In service'],
      ['IT-2250', 'VPN gateway', 'Noida', 'Network', '2026-09-19', '2027-08-21', 'In service'],
      ['IT-2282', 'QA runner', 'Delhi', 'Quality Engineering', '2026-09-24', '2027-02-28', 'In service'],
      ['IT-2291', 'Archive NAS', 'Ghaziabad', 'Infrastructure', '2026-09-26', '2026-12-15', 'Warranty review'],
      ['IT-2310', 'Monitoring node', 'Noida', 'Platform', '2026-09-28', '2027-10-09', 'In service'],
    ],
  },
  'Project_Timeline.xlsx': {
    format: 'SPREADSHEET',
    title: 'Workspace Release Plan',
    subtitle: 'Delivery tracking • Release 1.2',
    metadata: { Owner: 'Product Delivery', Status: 'In progress', LastUpdated: '14 Oct 2026' },
    columns: ['Workstream', 'Milestone', 'Owner', 'Due Date', 'Completion', 'Dependency', 'Status'],
    normal: [
      ['Planning', 'Requirements sign-off', 'Product team', '2026-10-21', '100%', 'Stakeholder review', 'Complete'],
      ['Platform', 'Integration review', 'Platform team', '2026-10-29', '65%', 'API contract', 'In progress'],
      ['Quality', 'Regression suite', 'QA team', '2026-11-02', '42%', 'Stable build', 'In progress'],
      ['Security', 'Access review', 'Security team', '2026-11-04', '30%', 'Role matrix', 'In progress'],
      ['Release', 'Release candidate', 'QA team', '2026-11-08', '20%', 'Regression suite', 'Planned'],
      ['Operations', 'Runbook sign-off', 'Operations team', '2026-11-09', '10%', 'Recovery test', 'Planned'],
      ['Release', 'Production readiness', 'Delivery lead', '2026-11-12', '0%', 'All workstreams', 'Not started'],
    ],
    decoy: [
      ['Planning', 'Requirements sign-off', 'Product team', '2026-10-23', '100%', 'Stakeholder review', 'Complete'],
      ['Platform', 'Integration review', 'Platform team', '2026-11-02', '45%', 'API contract', 'In progress'],
      ['Quality', 'Regression suite', 'QA team', '2026-11-05', '35%', 'Stable build', 'In progress'],
      ['Security', 'Access review', 'Security team', '2026-11-06', '25%', 'Role matrix', 'In progress'],
      ['Release', 'Release candidate', 'QA team', '2026-11-12', '10%', 'Regression suite', 'Planned'],
      ['Operations', 'Runbook sign-off', 'Operations team', '2026-11-13', '0%', 'Recovery test', 'Planned'],
      ['Release', 'Production readiness', 'Delivery lead', '2026-11-18', '0%', 'All workstreams', 'Not started'],
    ],
  },
  'Financial_Report.pdf': {
    format: 'DOCUMENT',
    title: 'Quarterly Finance Review',
    metadata: { ReportReference: 'FIN-Q3-026', PreparedBy: 'Finance Operations', ReportingPeriod: '01 Jul 2026 - 30 Sep 2026', ReviewStatus: 'Management review copy' },
    tableTitle: 'Quarterly summary (INR)',
    columns: ['Measure', 'Q2 FY2026', 'Q3 FY2026', 'Movement'],
    normalRows: [
      ['Operating revenue', '₹4.61 crore', '₹4.82 crore', '+4.6%'],
      ['Operating costs', '₹3.54 crore', '₹3.71 crore', '+4.8%'],
      ['Receivables at close', '₹61 lakh', '₹68 lakh', '+11.5%'],
      ['Operating margin', '23.2%', '23.0%', '-0.2 pts'],
    ],
    decoyRows: [
      ['Operating revenue', '₹4.72 crore', '₹4.96 crore', '+5.1%'],
      ['Operating costs', '₹3.62 crore', '₹3.84 crore', '+6.1%'],
      ['Receivables at close', '₹66 lakh', '₹74 lakh', '+12.1%'],
      ['Operating margin', '23.3%', '22.6%', '-0.7 pts'],
    ],
    normal: [
      'Revenue closed at ₹4.82 crore, 4.6% above the previous quarter. Growth was concentrated in renewals and managed support contracts; new project billing was broadly in line with the forecast.',
      'Operating costs were ₹3.71 crore. Cloud hosting and contractor support were the largest month-on-month movements, partly offset by lower travel and facilities spend.',
      'Receivables stood at ₹68 lakh at quarter close. Finance has requested owner confirmation for six invoices older than 45 days; the next reconciliation is scheduled for 18 October 2026.',
      'Action: department owners should confirm outstanding purchase orders before the October close. The controller will circulate the final variance sheet after the 17 October review.',
    ],
    decoy: [
      'Revenue closed at ₹4.96 crore, 5.1% above the previous quarter. Growth was concentrated in renewals and managed support contracts; new project billing was broadly in line with the forecast.',
      'Operating costs were ₹3.84 crore. Cloud hosting and contractor support were the largest month-on-month movements, partly offset by lower travel and facilities spend.',
      'Receivables stood at ₹74 lakh at quarter close. Finance has requested owner confirmation for seven invoices older than 45 days; the next reconciliation is scheduled for 21 October 2026.',
      'Action: department owners should confirm outstanding purchase orders before the October close. The controller will circulate the final variance sheet after the 20 October review.',
    ],
  },
  'Project_Report.pdf': {
    format: 'DOCUMENT',
    title: 'Workspace Release Status Report',
    metadata: { ProjectCode: 'DD-REL-12', ReportDate: '14 Oct 2026', PreparedBy: 'Product Delivery', Status: 'Amber - actions in progress' },
    columns: ['Workstream', 'Owner', 'Target date', 'Status'],
    normalRows: [
      ['API integration', 'Platform', '29 Oct 2026', 'In progress'],
      ['Access review', 'Security', '04 Nov 2026', 'In progress'],
      ['Regression suite', 'Quality', '02 Nov 2026', 'At risk'],
      ['Release candidate', 'QA', '08 Nov 2026', 'Planned'],
    ],
    decoyRows: [
      ['API integration', 'Platform', '02 Nov 2026', 'In progress'],
      ['Access review', 'Security', '06 Nov 2026', 'In progress'],
      ['Regression suite', 'Quality', '05 Nov 2026', 'At risk'],
      ['Release candidate', 'QA', '12 Nov 2026', 'Planned'],
    ],
    normal: [
      'The release remains broadly on track, although the integration review needs two additional test runs before it can be signed off. The workspace and audit timeline are available in the current build; the access review workflow is awaiting final validation.',
      'The team closed 18 of 24 planned items this week. The remaining items relate to role-change handling, download verification, keyboard navigation and the final regression pass.',
      'Risk: late changes to the authentication flow could reduce the test window. The delivery lead has asked engineering to freeze non-critical UI changes after 23 October.',
      'Next checkpoint: the release group meets on 20 October to confirm owners, unblock dependencies and decide whether the 8 November target remains achievable.',
    ],
    decoy: [
      'The release remains broadly on track, although the integration review needs three additional test runs before it can be signed off. The workspace and audit timeline are available in the current build; the evidence review workflow is awaiting final validation.',
      'The team closed 17 of 25 planned items this week. The remaining items relate to role-change handling, export verification, keyboard navigation and the final regression pass.',
      'Risk: late changes to the authentication flow could reduce the test window. The delivery lead has asked engineering to freeze non-critical UI changes after 26 October.',
      'Next checkpoint: the release group meets on 22 October to confirm owners, unblock dependencies and decide whether the 12 November target remains achievable.',
    ],
  },
  'Client_Contracts.docx': {
    format: 'DOCUMENT',
    title: 'Client Services Agreement - Northstar Supplies',
    subtitle: 'Agreement register • Legal and Procurement',
    metadata: { AgreementReference: 'CSA-2026-044', EffectiveDate: '01 Jan 2026', ReviewDate: '26 Sep 2026', Status: 'Approved' },
    sectionsNormal: [
      { heading: '1. Parties and scope', text: 'This agreement records the supply of office and infrastructure equipment by Northstar Supplies to the operations group. Service requests are raised through the procurement desk and approved by the designated cost-centre owner.' },
      { heading: '2. Term and renewal', text: 'The service term runs from 1 January 2026 through 31 December 2026. Either party may provide written non-renewal notice at least 45 days before the end of the term.' },
      { heading: '3. Fees and invoicing', text: 'The annual service value is ₹18.4 lakh before applicable taxes. Invoices are due within 30 days of receipt and must include the purchase-order reference and delivery confirmation.' },
      { heading: '4. Review record', text: 'The Legal team completed the latest review on 26 September 2026. Procurement will confirm the renewal decision with the service owner before the November planning meeting.' },
    ],
    sectionsDecoy: [
      { heading: '1. Parties and scope', text: 'This agreement records the supply of office and infrastructure equipment by Northstar Supplies to the operations group. Service requests are raised through the procurement desk and approved by the designated cost-centre owner.' },
      { heading: '2. Term and renewal', text: 'The service term runs from 15 January 2026 through 14 January 2027. Either party may provide written non-renewal notice at least 30 days before the end of the term.' },
      { heading: '3. Fees and invoicing', text: 'The annual service value is ₹19.1 lakh before applicable taxes. Invoices are due within 30 days of receipt and must include the purchase-order reference and delivery confirmation.' },
      { heading: '4. Review record', text: 'The Legal team completed the latest review on 29 September 2026. Procurement will confirm the renewal decision with the service owner before the December planning meeting.' },
    ],
    normal: [
      'Northstar Supplies provides office and infrastructure equipment under agreement CSA-2026-044. Requests are raised through the procurement desk and approved by the designated cost-centre owner.',
      'The service term runs from 1 January 2026 through 31 December 2026. The annual service value is ₹18.4 lakh before applicable taxes; invoices are due within 30 days of receipt.',
      'The Legal team recorded its latest review on 26 September 2026. Procurement will confirm the renewal decision with the service owner before the November planning meeting.',
    ],
    decoy: [
      'Northstar Supplies provides office and infrastructure equipment under agreement CSA-2026-044. Requests are raised through the procurement desk and approved by the designated cost-centre owner.',
      'The service term runs from 15 January 2026 through 14 January 2027. The annual service value is ₹19.1 lakh before applicable taxes; invoices are due within 30 days of receipt.',
      'The Legal team recorded its latest review on 29 September 2026. Procurement will confirm the renewal decision with the service owner before the December planning meeting.',
    ],
  },
  'Compliance_Report.pdf': {
    format: 'DOCUMENT',
    title: 'Quarterly Access Review - Compliance Summary',
    metadata: { ReviewReference: 'CMP-2026-Q3-018', Period: '01 Jul 2026 - 30 Sep 2026', Owner: 'Risk and Compliance', ReviewStatus: 'Owner sign-off in progress' },
    columns: ['Control', 'Sampled', 'Exceptions', 'Owner'],
    normalRows: [
      ['Application roles', '42', '2 pending confirmations', 'System owners'],
      ['Service accounts', '18', '1 rotation due', 'Platform'],
      ['Privileged access', '12', '0 open exceptions', 'Security'],
      ['Leaver checks', '9', '0 open exceptions', 'People Ops'],
    ],
    decoyRows: [
      ['Application roles', '44', '1 pending confirmation', 'System owners'],
      ['Service accounts', '16', '2 rotation due', 'Platform'],
      ['Privileged access', '13', '1 exception review', 'Security'],
      ['Leaver checks', '9', '0 open exceptions', 'People Ops'],
    ],
    normal: [
      'The September review sampled 42 application roles and 18 service accounts. Owners confirmed most of the access entries against the current responsibility matrix; three changes were approved during the review window.',
      'Two role assignments are awaiting owner confirmation. They remain unchanged until the respective managers respond, and both have been added to the follow-up register with an assigned due date.',
      'The platform team has one service-account rotation due before the next checkpoint. Evidence will be attached to the control record once the rotation and dependent job checks are complete.',
      'The next compliance checkpoint is scheduled for 4 December 2026. The compliance lead will circulate the exception register after the remaining owner confirmations are received.',
    ],
    decoy: [
      'The September review sampled 44 application roles and 16 service accounts. Owners confirmed most of the access entries against the current responsibility matrix; four changes were approved during the review window.',
      'One role assignment is awaiting owner confirmation. It remains unchanged until the respective manager responds, and it has been added to the follow-up register with an assigned due date.',
      'The platform team has two service-account rotations due before the next checkpoint. Evidence will be attached to the control record once the rotations and dependent job checks are complete.',
      'The next compliance checkpoint is scheduled for 8 December 2026. The compliance lead will circulate the exception register after the remaining owner confirmations are received.',
    ],
  },
  'Incident_Report.pdf': {
    format: 'DOCUMENT',
    title: 'Incident Review - Reporting Workspace',
    metadata: { IncidentReference: 'INC-2641', Severity: 'SEV-2', DetectedAt: '17 Sep 2026 16:28 IST', ResolvedAt: '17 Sep 2026 16:42 IST', Owner: 'Platform Operations' },
    columns: ['Time (IST)', 'Activity', 'Owner', 'Outcome'],
    normalRows: [
      ['16:28', 'Latency alert raised', 'Monitoring', 'Acknowledged'],
      ['16:32', 'Traffic shifted to standby', 'Platform', 'Service recovering'],
      ['16:38', 'Dependency pool reset', 'Platform', 'Latency normalising'],
      ['16:42', 'Recovery check completed', 'QA on-call', 'Resolved'],
    ],
    decoyRows: [
      ['16:31', 'Latency alert raised', 'Monitoring', 'Acknowledged'],
      ['16:35', 'Traffic shifted to standby', 'Platform', 'Service recovering'],
      ['17:01', 'Dependency pool reset', 'Platform', 'Latency normalising'],
      ['17:08', 'Recovery check completed', 'QA on-call', 'Resolved'],
    ],
    normal: [
      'Summary: the reporting workspace was intermittently unavailable for 14 minutes on 17 September 2026. Users could sign in, but several report pages timed out while the primary dependency pool was recovering.',
      'The on-call engineer shifted traffic to the standby pool, reset the affected worker group and verified the recovery checklist with QA. No records were lost and queued exports completed after service recovery.',
      'Contributing factor: the deployment health check did not wait long enough for the dependency pool to warm up. The configuration change is tracked under OPS-4821 and is due for review before the next release.',
      'Follow-up actions: extend the warm-up interval, add a synthetic report-generation probe, and confirm that the alert route reaches the backup on-call group.',
    ],
    decoy: [
      'Summary: the reporting workspace was intermittently unavailable for 19 minutes on 19 September 2026. Users could sign in, but several report pages timed out while the primary dependency pool was recovering.',
      'The on-call engineer shifted traffic to the standby pool, reset the affected worker group and verified the recovery checklist with QA. No records were lost and queued exports completed after service recovery.',
      'Contributing factor: the deployment health check did not wait long enough for the dependency pool to warm up. The configuration change is tracked under OPS-4837 and is due for review before the next release.',
      'Follow-up actions: extend the warm-up interval, add a synthetic report-generation probe, and confirm that the alert route reaches the backup on-call group.',
    ],
  },
  'Network_Architecture.pptx': {
    format: 'PRESENTATION',
    title: 'Network Architecture Review',
    subtitle: 'Platform Engineering • October 2026',
    metadata: { DocumentReference: 'NET-ARCH-026', Audience: 'Engineering and Operations', Status: 'Design review' },
    normalSlides: [
      { title: 'Architecture at a glance', bullets: ['Three logical zones: edge, application services and data services', 'Public requests terminate at the gateway before routing to internal services', 'Management traffic is kept separate from application traffic', 'The reporting workload can move to the standby pool during recovery'] },
      { title: 'Traffic flow', bullets: ['Client request -> edge gateway -> application router', 'Application services use the internal service network', 'Data services accept connections only from approved application groups', 'Health checks verify the gateway and reporting dependency pool'] },
      { title: 'Network segmentation', bullets: ['Application segment: 10.24.8.0/24', 'Management segment: 10.24.20.0/24', 'Service-to-service access is restricted by security group', 'Administrative access is routed through the management gateway'] },
      { title: 'Resilience and recovery', bullets: ['Standby reporting workers are maintained in a separate pool', 'Gateway health checks trigger traffic drain on repeated failure', 'Restore checklist includes dependency check, report smoke test and owner sign-off', 'Target recovery time for the reporting tier is 20 minutes'] },
      { title: 'Open actions', bullets: ['Confirm ownership for the standby route', 'Document the quarterly firewall review', 'Retest recovery with the next release candidate', 'Review changes in the weekly platform meeting'] },
    ],
    decoySlides: [
      { title: 'Architecture at a glance', bullets: ['Three logical zones: edge, application services and data services', 'Public requests terminate at the gateway before routing to internal services', 'Management traffic is kept separate from application traffic', 'The reporting workload can move to the standby pool during recovery'] },
      { title: 'Traffic flow', bullets: ['Client request -> edge gateway -> application router', 'Application services use the internal service network', 'Data services accept connections only from approved application groups', 'Health checks verify the gateway and reporting dependency pool'] },
      { title: 'Network segmentation', bullets: ['Application segment: 10.24.18.0/24', 'Management segment: 10.24.28.0/24', 'Service-to-service access is restricted by security group', 'Administrative access is routed through the management gateway'] },
      { title: 'Resilience and recovery', bullets: ['Standby reporting workers are maintained in a separate pool', 'Gateway health checks trigger traffic drain on repeated failure', 'Restore checklist includes dependency check, report smoke test and owner sign-off', 'Target recovery time for the reporting tier is 25 minutes'] },
      { title: 'Open actions', bullets: ['Confirm ownership for the standby route', 'Document the quarterly firewall review', 'Retest recovery with the next release candidate', 'Review changes in the weekly platform meeting'] },
    ],
  },
  'Credentials.txt': {
    format: 'TEXT',
    title: 'Reporting service access notes',
    metadata: { Owner: 'Platform Operations', LastReviewed: '02 Oct 2026', RotationWindow: '30 days' },
    normal:
      '# Reporting service access notes\nSERVICE_ACCOUNT=svc_reporting_read\nENVIRONMENT=staging\nENDPOINT=https://reports-stg.example.test/api\nSECRET_REFERENCE=vault://platform/reporting/service-account\nROTATION_DAYS=30\nOWNER_TEAM=platform-operations\nLAST_REVIEWED=2026-10-02\n',
    decoy:
      '# Reporting service access notes\nSERVICE_ACCOUNT=svc_reporting_export\nENVIRONMENT=staging\nENDPOINT=https://reports-archive.example.test/api\nSECRET_REFERENCE=vault://operations/reporting/export\nROTATION_DAYS=30\nOWNER_TEAM=operations-platform\nLAST_REVIEWED=2026-10-05\n',
  },
  'Access_Log.txt': {
    format: 'TEXT',
    title: 'Application access audit',
    metadata: { Environment: 'Staging', Period: '08 Oct 2026', Source: 'Gateway audit export' },
    normal:
      'timestamp,principal,action,resource,source_ip,result\n2026-10-08T09:14:22Z,ops.mehra,workspace_open,/reports/monthly,192.0.2.41,success\n2026-10-08T09:17:03Z,qa.iyer,file_read,/reports/monthly/q3.pdf,198.51.100.18,success\n2026-10-08T09:21:46Z,ops.mehra,search,/reports,192.0.2.41,success\n2026-10-08T09:33:10Z,svc_reporting_ro,export_start,/exports/finance,192.0.2.70,success\n2026-10-08T09:34:02Z,svc_reporting_ro,export_complete,/exports/finance,192.0.2.70,success\n2026-10-08T10:02:44Z,qa.iyer,file_read,/runbooks/reporting,198.51.100.18,success\n2026-10-08T10:18:56Z,ops.mehra,workspace_close,/reports/monthly,192.0.2.41,success\n',
    decoy:
      'timestamp,principal,action,resource,source_ip,result\n2026-10-08T09:16:12Z,ops.mehra,workspace_open,/reports/monthly,192.0.2.41,success\n2026-10-08T09:19:37Z,qa.iyer,file_read,/reports/monthly/q3.pdf,198.51.100.23,success\n2026-10-08T09:24:01Z,ops.mehra,search,/reports,192.0.2.41,success\n2026-10-08T09:41:10Z,svc_reporting_ro,export_start,/exports/finance,192.0.2.83,success\n2026-10-08T09:42:02Z,svc_reporting_ro,export_complete,/exports/finance,192.0.2.83,success\n2026-10-08T10:07:44Z,qa.iyer,file_read,/runbooks/reporting,198.51.100.23,success\n2026-10-08T10:23:56Z,ops.mehra,workspace_close,/reports/monthly,192.0.2.41,success\n',
  },
  'API_Configuration.txt': {
    format: 'TEXT',
    title: 'Reporting API client configuration',
    metadata: { Owner: 'Platform Integrations', ConfigVersion: '2.4', LastChanged: '06 Oct 2026' },
    normal:
      '# reporting-api / staging\nAPP_ENV=staging\nAPI_BASE_URL=https://api-stg.example.test/v2\nREQUEST_TIMEOUT_MS=4500\nRETRY_COUNT=3\nCLIENT_ID=reporting-dashboard\nAUTH_MODE=managed-identity\nSECRET_REFERENCE=vault://platform/reporting/client-secret\nROTATION_DAYS=30\nOWNER_TEAM=platform-integrations\n',
    decoy:
      '# reporting-api / staging\nAPP_ENV=staging\nAPI_BASE_URL=https://api-archive.example.test/v2\nREQUEST_TIMEOUT_MS=5000\nRETRY_COUNT=4\nCLIENT_ID=reporting-exporter\nAUTH_MODE=managed-identity\nSECRET_REFERENCE=vault://operations/reporting/export-client\nROTATION_DAYS=30\nOWNER_TEAM=operations-platform\n',
  },
  'Backup_Documents.zip': {
    format: 'ARCHIVE',
    normal: ['project-notes.pdf', 'employee-list.xlsx', 'training-readme.txt'],
    decoy: [
      'project-notes.pdf',
      'access-review.xlsx',
      'finance-reconciliation.pdf',
    ],
  },
  'Backup_Manifest.zip': {
    format: 'ARCHIVE',
    normal: ['inventory.csv', 'retention-policy.pdf', 'restore-checklist.txt'],
    decoy: ['inventory.csv', 'recovery-plan.pdf', 'service-map.txt'],
  },
}

function getAssetPreview(asset) {
  const isDecoy = asset.workspace_type === 'DECOY'
  const banner = isDecoy
    ? 'DECOY RESOURCE - CONTROLLED ALTERNATE COPY'
    : 'NORMAL RESOURCE - PRIMARY WORKSPACE COPY'
  const variant = isDecoy ? 'decoy' : 'normal'
  const titleFromName = String(asset.name || 'Operations document')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]/g, ' ')

  const catalogPreview = CATALOG_PREVIEWS[asset.name]
  if (catalogPreview) {
    const metadata = catalogPreview.metadata ? { ...catalogPreview.metadata } : {}
    if (catalogPreview.format === 'SPREADSHEET') {
      return {
        format: 'SPREADSHEET',
        banner,
        title: catalogPreview.title || titleFromName,
        subtitle: catalogPreview.subtitle || 'Operations register',
        metadata,
        columns: [...catalogPreview.columns],
        rows: (catalogPreview[variant] || []).map((row) => [...row]),
        footer: catalogPreview.footer || 'For internal planning and reconciliation.',
      }
    }
    if (catalogPreview.format === 'DOCUMENT') {
      return {
        format: 'DOCUMENT',
        banner,
        title: catalogPreview.title || titleFromName,
        subtitle: catalogPreview.subtitle || 'Operations • Internal circulation',
        metadata,
        sections: (catalogPreview[isDecoy ? 'sectionsDecoy' : 'sectionsNormal'] || []).map((section) => ({ ...section })),
        paragraphs: [...(catalogPreview[variant] || [])],
        columns: catalogPreview.columns ? [...catalogPreview.columns] : undefined,
        rows: [...(catalogPreview[isDecoy ? 'decoyRows' : 'normalRows'] || [])].map((row) => [...row]),
        tableTitle: catalogPreview.tableTitle || 'Register details',
        footer: catalogPreview.footer || 'Prepared for internal review.',
      }
    }
    if (catalogPreview.format === 'PRESENTATION') {
      return {
        format: 'PRESENTATION',
        banner,
        title: catalogPreview.title || titleFromName,
        subtitle: catalogPreview.subtitle || 'Platform Engineering • Operations review',
        metadata,
        slides: (catalogPreview[isDecoy ? 'decoySlides' : 'normalSlides'] || []).map((slide) => ({
          ...slide,
          bullets: [...(slide.bullets || [])],
        })),
      }
    }
    if (catalogPreview.format === 'TEXT') {
      return {
        format: 'TEXT',
        banner,
        title: catalogPreview.title || titleFromName,
        metadata,
        content: catalogPreview[variant] || '',
      }
    }
    return {
      format: 'ARCHIVE',
      banner,
      title: catalogPreview.title || titleFromName,
      metadata,
      entries: [...(catalogPreview[variant] || [])],
    }
  }

  if (asset.type === 'SPREADSHEET') {
    return {
      format: 'SPREADSHEET',
      banner,
      title: titleFromName,
      subtitle: 'Operations register • Updated 14 Oct 2026',
      metadata: { Owner: 'Operations', Status: 'In review' },
      columns: ['Record ID', 'Department', 'Amount', 'Updated', 'Status'],
      rows: isDecoy
        ? [
            ['OPS-128', 'Finance', '₹12,84,000', '2026-10-06', 'Review due'],
            ['OPS-205', 'Operations', '₹9,40,000', '2026-10-08', 'Approved'],
            ['OPS-311', 'Engineering', '₹15,25,000', '2026-10-10', 'In progress'],
            ['OPS-412', 'People Operations', '₹7,80,000', '2026-10-11', 'Approved'],
            ['OPS-447', 'Product', '₹6,45,000', '2026-10-12', 'Owner check'],
          ]
        : [
            ['OPS-128', 'Finance', '₹12,74,000', '2026-10-04', 'Approved'],
            ['OPS-205', 'Operations', '₹9,15,000', '2026-10-07', 'Approved'],
            ['OPS-311', 'Engineering', '₹14,95,000', '2026-10-09', 'In progress'],
            ['OPS-412', 'People Operations', '₹7,62,000', '2026-10-10', 'Approved'],
            ['OPS-447', 'Product', '₹6,28,000', '2026-10-13', 'Owner check'],
          ],
    }
  }

  if (asset.type === 'PDF' || asset.type === 'DOCX') {
    return {
      format: 'DOCUMENT',
      banner,
      title: titleFromName,
      subtitle: 'Operations • Internal circulation',
      metadata: { Reference: 'OPS-2026-041', PreparedBy: 'Operations', Status: 'For review' },
      sections: [
        { heading: 'Purpose', text: 'This document records the current position, the decisions made and the follow-up actions agreed by the responsible team.' },
        { heading: 'Current position', text: isDecoy
          ? 'The review is complete, with one dependency still awaiting confirmation from the service owner.'
          : 'The review is complete, with the remaining dependency confirmed by the service owner.' },
        { heading: 'Next steps', text: 'Owners should update the action register before the next weekly operations meeting.' },
      ],
      paragraphs: [
        'The owner reviewed the latest entries on 14 October 2026. Supporting records are retained with the project register.',
        'Open actions should be closed with evidence attached to the relevant work item.',
      ],
    }
  }

  if (asset.type === 'PPTX') {
    return {
      format: 'PRESENTATION',
      banner,
      title: titleFromName,
      subtitle: 'Operations review • 14 Oct 2026',
      metadata: { Audience: 'Engineering and Operations', Status: 'For review' },
      slides: [
        { title: 'Purpose and scope', bullets: ['Confirm the current service position', 'Review dependencies and open actions', 'Agree ownership for the next checkpoint'] },
        { title: 'Current position', bullets: isDecoy
          ? ['Core services are available', 'One dependency remains under owner review', 'Monitoring remains in place until confirmation']
          : ['Core services are available', 'Dependency checks have completed', 'Monitoring thresholds remain unchanged'] },
        { title: 'Actions for this week', bullets: ['Update the runbook', 'Attach review evidence', 'Confirm dates at the weekly operations meeting'] },
      ],
    }
  }

  if (asset.type === 'TEXT') {
    return {
      format: 'TEXT',
      banner,
      title: titleFromName,
      content: isDecoy
        ? '# Reporting service access notes\nSERVICE_ACCOUNT=svc_reporting_export\nENVIRONMENT=staging\nENDPOINT=https://reports-archive.example.test/api\nSECRET_REFERENCE=vault://operations/reporting/export\nROTATION_DAYS=30\nOWNER_TEAM=operations-platform\nLAST_REVIEWED=2026-10-02\n'
        : '# Reporting service access notes\nSERVICE_ACCOUNT=svc_reporting_read\nENVIRONMENT=staging\nENDPOINT=https://reports-stg.example.test/api\nSECRET_REFERENCE=vault://platform/reporting/service-account\nROTATION_DAYS=30\nOWNER_TEAM=platform-operations\nLAST_REVIEWED=2026-10-02\n',
    }
  }

  return {
    format: 'ARCHIVE',
    banner,
    title: titleFromName,
    entries: isDecoy
      ? ['access-review.xlsx', 'finance-reconciliation.pdf', 'service-contacts.txt', 'deployment-checklist.docx']
      : ['project-notes.pdf', 'employee-list.xlsx', 'operations-readme.txt', 'release-checklist.docx'],
  }
}

module.exports = {
  getWorkspace,
  getAssetForSession,
  getEquivalentAsset,
  getAssetPreview,
  searchWorkspaceAssets,
  getAssetFolder,
  sanitizeAssetForUser,
  sanitizeWorkspaceForUser,
  sanitizePreviewForUser,
  buildDownloadContent,
}
