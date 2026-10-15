import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import DecoyPortal from './DecoyPortal'

const TYPE_META = {
  SPREADSHEET: {
    icon: '▦',
    label: 'Spreadsheet',
    accent: 'text-emerald-300 border-emerald-900/50 bg-emerald-950/20',
  },
  PDF: {
    icon: '◫',
    label: 'PDF',
    accent: 'text-rose-300 border-rose-900/50 bg-rose-950/20',
  },
  DOCX: {
    icon: 'W',
    label: 'Word document',
    accent: 'text-blue-300 border-blue-900/50 bg-blue-950/20',
  },
  PPTX: {
    icon: 'P',
    label: 'PowerPoint',
    accent: 'text-orange-300 border-orange-900/50 bg-orange-950/20',
  },
  TEXT: {
    icon: '≡',
    label: 'Text',
    accent: 'text-amber-300 border-amber-900/50 bg-amber-950/20',
  },
  ARCHIVE: {
    icon: '▧',
    label: 'Archive',
    accent: 'text-violet-300 border-violet-900/50 bg-violet-950/20',
  },
}

function WorkspaceExplorer({ workspace, onRefresh }) {
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('ALL')
  const [type, setType] = useState('ALL')
  const [results, setResults] = useState(workspace?.assets || [])
  const [selected, setSelected] = useState(null)
  const [loadingId, setLoadingId] = useState(null)
  const [message, setMessage] = useState('')
  const [searching, setSearching] = useState(false)
  const [portalUser, setPortalUser] = useState('')
  const [portalPassword, setPortalPassword] = useState('')
  const [portalBusy, setPortalBusy] = useState(false)
  const [portalMessage, setPortalMessage] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        return
      }

      setSearching(true)

      try {
        const response = await api.post('/api/workspace/search', {
          query: query.trim(),
        })
        setResults(response.data.assets || [])
      } catch (error) {
        setMessage(
          error.response?.data?.message || 'Unable to search workspace'
        )
      } finally {
        setSearching(false)
      }
    }, 250)

    return () => window.clearTimeout(timer)
  }, [query, workspace?.assets])

  const folders = useMemo(() => {
    return [
      'ALL',
      ...Array.from(
        new Set(
          (workspace?.assets || []).map((asset) => asset.folder).filter(Boolean)
        )
      ),
    ]
  }, [workspace?.assets])

  const visibleAssets = useMemo(() => {
    const sourceAssets = query.trim() ? results : workspace?.assets || []

    return sourceAssets.filter((asset) => {
      const folderMatch = folder === 'ALL' || asset.folder === folder
      const typeMatch = type === 'ALL' || asset.type === type
      return folderMatch && typeMatch
    })
  }, [folder, query, results, type, workspace?.assets])

  const counts = useMemo(() => {
    return {
      total: workspace?.assets?.length || 0,
      sensitive: (workspace?.assets || []).filter((asset) =>
        ['MEDIUM', 'HIGH', 'CRITICAL'].includes(asset.sensitivity)
      ).length,
      critical: (workspace?.assets || []).filter(
        (asset) => asset.sensitivity === 'CRITICAL'
      ).length,
    }
  }, [workspace?.assets])

  const openAsset = async (assetId) => {
    setLoadingId(assetId)
    setMessage('')

    try {
      const response = await api.post(
        '/api/workspace/assets/' + assetId + '/open'
      )

      setSelected({
        ...response.data.asset,
        preview: response.data.preview,
      })

      await onRefresh()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to open this synthetic file'
      )
    } finally {
      setLoadingId(null)
    }
  }

  const interactWithDecoyPortal = async (event) => {
    event.preventDefault()

    if (!portalUser.trim() || !portalPassword) {
      setPortalMessage(
        'Enter any synthetic values to trigger the controlled portal interaction.'
      )
      return
    }

    setPortalBusy(true)
    setPortalMessage('Recording synthetic portal interaction…')

    try {
      await api.post('/api/workspace/decoy-portal/interact')
      setPortalMessage(
        'Interaction recorded. Input values were discarded and were never sent to the backend.'
      )
      setPortalUser('')
      setPortalPassword('')
      await onRefresh()
    } catch (error) {
      setPortalMessage(
        error.response?.data?.message || 'Unable to record portal interaction'
      )
    } finally {
      setPortalBusy(false)
    }
  }

  const downloadAsset = async (asset) => {
    try {
      const response = await api.post(
        '/api/workspace/assets/' + asset.id + '/download'
      )

      const download = response.data.download || {}
      const bytes = download.contentBase64
        ? Uint8Array.from(atob(download.contentBase64), (character) => character.charCodeAt(0))
        : new TextEncoder().encode('')
      const blob = new Blob([bytes], {
        type: download.contentType || 'application/octet-stream',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = download.filename || asset.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)

      setMessage('Downloaded ' + (download.filename || asset.name) + '; the access event was recorded.')
      await onRefresh()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to download synthetic copy'
      )
    }
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-cyan-900/40 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.15),transparent_34%),linear-gradient(135deg,#081522,#070c16)] p-7 shadow-2xl">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-cyan-800 bg-cyan-950/30 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300">
                Workspace Explorer
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                {workspace?.workspaceType || 'Loading'}
              </span>
            </div>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              {workspace?.workspaceType === 'DECOY'
                ? 'Controlled deception workspace'
                : 'Your synthetic workspace'}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Open, search and inspect application-level files. Each meaningful
              interaction creates telemetry for the active security session.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:min-w-[360px]">
            <Stat label="Files" value={counts.total} />
            <Stat label="Sensitive" value={counts.sensitive} />
            <Stat label="Critical" value={counts.critical} />
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 lg:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search workspace files</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search files, folders, types or sensitivity..."
              className="w-full rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-3.5 text-sm text-white outline-none transition placeholder:text-slate-700 focus:border-cyan-700"
            />
          </label>

          <select
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3.5 text-sm text-white outline-none"
          >
            {folders.map((item) => (
              <option key={item} value={item}>
                {item === 'ALL' ? 'All folders' : item}
              </option>
            ))}
          </select>

          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3.5 text-sm text-white outline-none"
          >
            <option value="ALL">All file types</option>
            <option value="SPREADSHEET">Excel workbooks</option>
            <option value="PDF">PDF documents</option>
            <option value="DOCX">Word documents</option>
            <option value="PPTX">PowerPoint decks</option>
            <option value="TEXT">Text files</option>
            <option value="ARCHIVE">ZIP archives</option>
          </select>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600">
            {searching
              ? 'Searching…'
              : visibleAssets.length + ' resources shown'}
          </span>
          {workspace?.banner && (
            <span className="rounded-full border border-slate-800 bg-slate-950 px-3 py-1.5 text-[10px] font-bold text-slate-500">
              {workspace.banner}
            </span>
          )}
        </div>
      </section>

      {message && (
        <div className="rounded-2xl border border-cyan-900/50 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-300">
          {message}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="h-fit rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="px-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-600">
            Folders
          </p>
          <div className="mt-3 space-y-1">
            {folders.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFolder(item)}
                className={
                  'flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-bold transition ' +
                  (folder === item
                    ? 'bg-cyan-950/40 text-cyan-200'
                    : 'text-slate-500 hover:bg-slate-800 hover:text-slate-200')
                }
              >
                <span>{item === 'ALL' ? 'All files' : item}</span>
                <span className="text-[10px] text-slate-600">
                  {item === 'ALL'
                    ? workspace?.assets?.length || 0
                    : (workspace?.assets || []).filter(
                        (asset) => asset.folder === item
                      ).length}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-emerald-900/40 bg-emerald-950/10 p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-300">
              Safety boundary
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {workspace?.safety ||
                'Workspace content is synthetic and controlled.'}
            </p>
          </div>
        </aside>

        <div>
          {visibleAssets.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleAssets.map((asset) => (
                <FileCard
                  key={asset.id}
                  asset={asset}
                  loading={loadingId === asset.id}
                  onOpen={() => openAsset(asset.id)}
                  onDownload={() => downloadAsset(asset)}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center">
              <p className="text-sm font-bold text-slate-300">
                No matching synthetic resources
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Try another folder, file type or search term.
              </p>
            </div>
          )}
        </div>
      </section>

      {workspace?.workspaceType === 'DECOY' && (
        <DecoyPortal
          username={portalUser}
          password={portalPassword}
          busy={portalBusy}
          message={portalMessage}
          onUsernameChange={setPortalUser}
          onPasswordChange={setPortalPassword}
          onSubmit={interactWithDecoyPortal}
        />
      )}

      {selected && (
        <FileViewer
          asset={selected}
          onClose={() => setSelected(null)}
          onDownload={() => downloadAsset(selected)}
        />
      )}
    </div>
  )
}

function FileCard({ asset, loading, onOpen, onDownload }) {
  const meta = TYPE_META[asset.type] || TYPE_META.TEXT
  const sensitivityClass =
    {
      LOW: 'text-emerald-300 border-emerald-900/50 bg-emerald-950/20',
      MEDIUM: 'text-amber-300 border-amber-900/50 bg-amber-950/20',
      HIGH: 'text-orange-300 border-orange-900/50 bg-orange-950/20',
      CRITICAL: 'text-red-300 border-red-900/50 bg-red-950/20',
    }[asset.sensitivity] || 'text-slate-400 border-slate-800 bg-slate-950'

  return (
    <article
      onDoubleClick={onOpen}
      className="group overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/80 shadow-lg transition duration-200 hover:-translate-y-1 hover:border-slate-600 hover:shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-5 py-4">
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-2xl border text-xl ${meta.accent}`}
        >
          {meta.icon}
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${sensitivityClass}`}
        >
          {asset.sensitivity}
        </span>
      </div>

      <div className="p-5">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600">
          {asset.folder || 'General'} · {meta.label}
        </p>
        <h3 className="mt-2 truncate text-base font-black text-white">
          {asset.name}
        </h3>
        <p className="mt-2 min-h-10 text-xs leading-5 text-slate-400">
          {getAdminFileDescription(asset)}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <p className="text-slate-600">Workspace</p>
            <p className="mt-1 font-bold text-slate-300">
              {asset.workspace_type}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <p className="text-slate-600">Telemetry</p>
            <p className="mt-1 font-bold text-cyan-300">Tracked</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpen}
            disabled={loading}
            className="rounded-xl bg-cyan-500 px-3 py-2.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Opening…' : 'Open file'}
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="rounded-xl border border-slate-700 px-3 py-2.5 text-sm font-black text-slate-300 transition hover:bg-slate-800 hover:text-white"
            title="Download in the file's original format; this creates a separate download security event"
          >
            Download
          </button>
        </div>
        <p className="mt-2 text-[10px] text-slate-700">
          Double-click also opens the file
        </p>
      </div>
    </article>
  )
}

function getAdminFileDescription(asset) {
  const name = String(asset?.name || '').toLowerCase()
  const descriptions = {
    'payroll.xlsx': 'September payroll register with deductions and net pay',
    'employee_list.xlsx': 'People Operations directory with roles and office assignments',
    'financial_report.pdf': 'Quarterly revenue, operating cost and receivables review',
    'project_report.pdf': 'Release status, dependencies and owner actions',
    'credentials.txt': 'Service-account notes and vault references',
    'backup_documents.zip': 'Project records and supporting working documents',
    'access_log.txt': 'Timestamped gateway access and activity records',
    'api_configuration.txt': 'Staging endpoint, retry policy and client settings',
    'backup_manifest.zip': 'Inventory, retention and recovery checklist archive',
    'client_contracts.docx': 'Service agreement, renewal terms and review record',
    'compliance_report.pdf': 'Control sample, exceptions and owner follow-ups',
    'incident_report.pdf': 'Incident timeline, resolution and corrective actions',
    'network_architecture.pptx': 'Architecture slides covering traffic, segmentation and recovery',
    'project_timeline.xlsx': 'Release milestones, owners, dependencies and due dates',
    'quarterly_budget.xlsx': 'Budget versus actual spend by cost centre',
    'system_inventory.xlsx': 'Hardware inventory with sites, audit dates and status',
    'vendor_list.xlsx': 'Approved suppliers, service owners and renewal dates',
  }
  return descriptions[name] || ({
    SPREADSHEET: 'Business register with owners, dates and status',
    PDF: 'Report with supporting notes and review details',
    DOCX: 'Formatted business document for internal review',
    PPTX: 'Presentation with key points and follow-up actions',
    TEXT: 'Configuration notes and operational records',
    ARCHIVE: 'Archive of related operational documents',
  }[asset.type] || 'Working document')
}

function FileViewer({ asset, onClose, onDownload }) {
  const preview = asset.preview

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <section className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-950 shadow-2xl">
        <header className="border-b border-slate-800 bg-slate-900 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-cyan-800 bg-cyan-950/30 px-2.5 py-1 text-[10px] font-black uppercase text-cyan-300">
                  {asset.type}
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-black uppercase text-slate-500">
                  {asset.folder || 'General'}
                </span>
                {asset.workspace_type === 'DECOY' && (
                  <span className="rounded-full border border-red-800 bg-red-950/30 px-2.5 py-1 text-[10px] font-black uppercase text-red-300">
                    Deception resource
                  </span>
                )}
              </div>
              <h2 className="mt-2 truncate text-2xl font-black text-white">
                {asset.name}
              </h2>
              <p className="mt-1 text-xs text-slate-500">{preview?.banner}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onDownload}
                className="rounded-xl border border-cyan-800 bg-cyan-950/20 px-4 py-2.5 text-xs font-black text-cyan-300 hover:bg-cyan-950/40"
              >
                Download file
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-4 sm:p-8">
          {preview?.format === 'SPREADSHEET' && (
            <SpreadsheetPreview title={preview.title} subtitle={preview.subtitle} metadata={preview.metadata} columns={preview.columns} rows={preview.rows} footer={preview.footer} />
          )}
          {preview?.format === 'DOCUMENT' && (
            <DocumentPreview title={preview.title} subtitle={preview.subtitle} metadata={preview.metadata} sections={preview.sections} paragraphs={preview.paragraphs} columns={preview.columns} rows={preview.rows} tableTitle={preview.tableTitle} footer={preview.footer} />
          )}
          {preview?.format === 'PRESENTATION' && (
            <PresentationPreview title={preview.title} subtitle={preview.subtitle} metadata={preview.metadata} slides={preview.slides} />
          )}
          {preview?.format === 'TEXT' && (
            <TextPreview title={preview.title || asset.name} content={preview.content} />
          )}
          {preview?.format === 'ARCHIVE' && (
            <ArchivePreview entries={preview.entries} />
          )}
        </div>

        <footer className="border-t border-slate-800 bg-slate-900 px-5 py-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-5 text-slate-500">
              Opened content is synthetic. The ASSET_VIEW event for this
              resource was recorded for the active security session.
            </p>
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-300">
              Safe simulation
            </span>
          </div>
        </footer>
      </section>
    </div>
  )
}

function SpreadsheetPreview({ title, subtitle, metadata, columns, rows, footer }) {
  return (
    <div className="mx-auto max-w-6xl overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xl">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-5">
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
          <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1">Excel workbook</span>
          <span>{rows?.length || 0} records</span>
        </div>
        <h3 className="mt-3 text-2xl font-black text-slate-900">{title || 'Workbook'}</h3>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        {metadata && <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">{Object.entries(metadata).map(([key, value]) => <p key={key} className="text-xs text-slate-500"><span className="font-bold">{key.replace(/([A-Z])/g, ' $1')}:</span> {value}</p>)}</div>}
      </div>
      <div className="overflow-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-300">
            <tr>{columns?.map((column) => <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>)}</tr>
          </thead>
          <tbody>{(rows || []).map((row, index) => <tr key={index} className={`border-t border-slate-200 ${index % 2 ? 'bg-slate-50' : 'bg-white'}`}>{row.map((cell, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-4 py-3 text-slate-700">{cell}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {footer && <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">{footer}</div>}
    </div>
  )
}

function DocumentPreview({ title, subtitle, metadata, sections, paragraphs, columns, rows, tableTitle, footer }) {
  return (
    <article className="mx-auto max-w-4xl rounded-md border border-slate-200 bg-white px-8 py-10 text-slate-900 shadow-xl sm:px-12 sm:py-14">
      <header className="border-b-2 border-slate-200 pb-5">
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-blue-700">Business document</p>
        <h3 className="mt-3 text-3xl font-black leading-tight">{title}</h3>
        {subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}
        {metadata && <dl className="mt-5 grid gap-x-6 gap-y-2 sm:grid-cols-2">{Object.entries(metadata).map(([key, value]) => <div key={key} className="flex gap-2 text-xs"><dt className="min-w-28 font-bold text-slate-500">{key.replace(/([A-Z])/g, ' $1')}</dt><dd className="text-slate-700">{value}</dd></div>)}</dl>}
      </header>
      <div className="mt-7 space-y-5 text-sm leading-7 text-slate-700">
        {sections?.map((section, index) => <section key={section.heading || index}>{section.heading && <h4 className="mb-2 text-base font-black text-slate-900">{section.heading}</h4>}{section.text && <p>{section.text}</p>}{section.paragraphs?.map((paragraph) => <p key={paragraph} className="mt-2">{paragraph}</p>)}</section>)}
        {(paragraphs || []).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {columns?.length > 0 && rows?.length > 0 && <section className="mt-8"><h4 className="mb-3 text-sm font-black text-slate-900">{tableTitle || 'Supporting schedule'}</h4><div className="overflow-auto"><table className="min-w-full text-left text-xs"><thead className="bg-slate-100 text-slate-700"><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex} className="border-b border-slate-200">{row.map((cell, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-3 py-2">{cell}</td>)}</tr>)}</tbody></table></div></section>}
      {footer && <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-500">{footer}</footer>}
      <div className="mt-8 flex justify-between border-t border-slate-200 pt-3 text-[10px] uppercase tracking-wide text-slate-400"><span>Internal circulation</span><span>Document preview</span></div>
    </article>
  )
}

function PresentationPreview({ title, subtitle, metadata, slides }) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="rounded-xl border border-slate-300 bg-white px-5 py-4 shadow-sm">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600">PowerPoint presentation</p>
        <h3 className="mt-2 text-2xl font-black text-slate-950">{title}</h3>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        {metadata && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">{Object.entries(metadata).map(([key, value]) => <p key={key} className="text-xs text-slate-500"><span className="font-bold">{key}:</span> {value}</p>)}</div>}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">{(slides || []).map((slide, index) => (
        <article key={slide.title || index} className="aspect-[16/9] overflow-hidden rounded-xl border border-slate-300 bg-white shadow-md">
          <div className={`h-2 ${index === 0 ? 'bg-blue-950' : 'bg-cyan-700'}`} />
          <div className="flex h-full flex-col p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3"><span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Operations review</span><span className="text-xs font-bold text-slate-400">{String(index + 1).padStart(2, '0')}</span></div>
            <h4 className="mt-5 text-xl font-black leading-tight text-slate-950 sm:text-2xl">{slide.title}</h4>
            <ul className="mt-4 space-y-2 overflow-auto text-sm leading-5 text-slate-700">{(slide.bullets || []).map((bullet) => <li key={bullet} className="flex gap-2"><span className="mt-1 text-cyan-700">•</span><span>{bullet}</span></li>)}</ul>
            <p className="mt-auto pt-3 text-[10px] uppercase tracking-wide text-slate-400">Platform Engineering • Internal</p>
          </div>
        </article>
      ))}</div>
    </div>
  )
}

function TextPreview({ title, content }) {
  return (
    <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-xl">
      <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-4"><span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /><span className="ml-2 text-xs font-semibold text-slate-300">{title || 'Text file'}</span></div>
      <pre className="overflow-auto p-6 text-sm leading-7 text-emerald-300">{content}</pre>
    </div>
  )
}

function ArchivePreview({ entries }) {
  return (
    <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Archive contents</p><p className="mt-1 text-lg font-black text-slate-900">{entries?.length || 0} items</p></div>
      <div className="divide-y divide-slate-100">{(entries || []).map((entry) => <div key={entry} className="flex items-center gap-3 px-5 py-4"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-sm font-black text-slate-700">{entry.toLowerCase().endsWith('.xlsx') ? 'X' : entry.toLowerCase().endsWith('.pdf') ? 'P' : entry.toLowerCase().endsWith('.docx') ? 'W' : 'T'}</span><div><p className="text-sm font-bold text-slate-900">{entry}</p><p className="mt-0.5 text-xs text-slate-500">File in archive</p></div></div>)}</div>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 text-center">
      <p className="text-[10px] font-black uppercase tracking-wide text-slate-600">
        {label}
      </p>
      <p className="mt-1 text-lg font-black text-white">{value}</p>
    </div>
  )
}

export default WorkspaceExplorer
