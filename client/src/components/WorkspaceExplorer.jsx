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

      const preview = response.data.preview || {}
      const extension =
        asset.type === 'SPREADSHEET'
          ? 'csv'
          : asset.type === 'TEXT'
            ? 'txt'
            : 'txt'

      const content = buildSyntheticDownload(asset, preview)
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download =
        asset.name.replace(/\.[^.]+$/, '') + '-synthetic-copy.' + extension
      anchor.click()
      URL.revokeObjectURL(url)

      setMessage('Synthetic copy downloaded. The download event was recorded.')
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
            <option value="SPREADSHEET">Spreadsheets</option>
            <option value="PDF">PDF</option>
            <option value="TEXT">Text</option>
            <option value="ARCHIVE">Archives</option>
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
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Application-level synthetic resource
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

        <div className="mt-5 grid grid-cols-[1fr_auto] gap-2">
          <button
            type="button"
            onClick={onOpen}
            disabled={loading}
            className="rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Opening…' : 'Open file'}
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="rounded-xl border border-slate-700 px-3 py-2.5 text-xs font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
            title="Download synthetic copy"
          >
            ↓
          </button>
        </div>
        <p className="mt-2 text-[10px] text-slate-700">
          Double-click also opens the file
        </p>
      </div>
    </article>
  )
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
                Download synthetic copy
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
            <SpreadsheetPreview columns={preview.columns} rows={preview.rows} />
          )}
          {preview?.format === 'DOCUMENT' && (
            <DocumentPreview
              title={preview.title}
              paragraphs={preview.paragraphs}
            />
          )}
          {preview?.format === 'TEXT' && (
            <TextPreview content={preview.content} />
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

function SpreadsheetPreview({ columns, rows }) {
  return (
    <div className="mx-auto max-w-5xl overflow-auto rounded-2xl border border-slate-300 bg-white shadow-xl">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
          Spreadsheet preview
        </p>
        <p className="mt-1 text-sm font-bold text-slate-800">
          Synthetic business data
        </p>
      </div>
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-300">
          <tr>
            {columns.map((column) => (
              <th key={column} className="whitespace-nowrap px-4 py-3">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-slate-200 bg-white">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="whitespace-nowrap px-4 py-3 text-slate-700"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DocumentPreview({ title, paragraphs }) {
  return (
    <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-xl sm:p-12">
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400">
        Synthetic document
      </p>
      <h3 className="mt-4 text-3xl font-black leading-tight">{title}</h3>
      <div className="mt-8 space-y-6 text-sm leading-8 text-slate-700">
        {paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <div className="mt-10 border-t border-slate-200 pt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
        DecoyDesk controlled resource
      </div>
    </article>
  )
}

function TextPreview({ content }) {
  return (
    <div className="mx-auto max-w-4xl overflow-hidden rounded-2xl bg-slate-950 shadow-xl">
      <div className="border-b border-slate-800 px-5 py-4">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300">
          Text file preview
        </p>
      </div>
      <pre className="overflow-auto p-6 text-sm leading-7 text-emerald-300">
        {content}
      </pre>
    </div>
  )
}

function ArchivePreview({ entries }) {
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 rounded-2xl border border-slate-300 bg-white p-5">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
          Archive manifest
        </p>
        <p className="mt-1 text-lg font-black text-slate-900">
          {entries.length} synthetic entries
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {entries.map((entry) => (
          <div
            key={entry}
            className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm"
          >
            <p className="text-sm font-bold text-slate-900">{entry}</p>
            <p className="mt-1 text-xs text-slate-500">
              Synthetic archive entry
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

function buildSyntheticDownload(asset, preview) {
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
    return [preview.title, '', ...preview.paragraphs].join('\n\n')
  }

  if (preview.format === 'TEXT') {
    return preview.content || ''
  }

  return [
    'DecoyDesk synthetic archive manifest',
    'File: ' + asset.name,
    '',
    ...(preview.entries || []),
  ].join('\n')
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
