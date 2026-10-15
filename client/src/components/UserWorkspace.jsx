import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'

const TYPE_META = {
  SPREADSHEET: { icon: '▦', label: 'Excel workbook' },
  PDF: { icon: '▤', label: 'PDF document' },
  DOCX: { icon: 'W', label: 'Word document' },
  PPTX: { icon: 'P', label: 'PowerPoint deck' },
  TEXT: { icon: '≡', label: 'Text file' },
  ARCHIVE: { icon: '▧', label: 'ZIP archive' },
}

function UserWorkspace({ workspace, onRefresh, onLogout, username }) {
  const [selectedFolder, setSelectedFolder] = useState('All files')
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('decoydesk_user_theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const isDark = theme === 'dark'

  useEffect(() => {
    try {
      localStorage.setItem('decoydesk_user_theme', theme)
    } catch {
      // Theme still works for this session if storage is unavailable.
    }
  }, [theme])

  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [loadingId, setLoadingId] = useState('')
  const [message, setMessage] = useState('')

  const files = searchResults || workspace?.assets || []
  const folders = useMemo(() => {
    const unique = Array.from(
      new Set((workspace?.assets || []).map((asset) => asset.folder || 'General'))
    )
    return ['All files', ...unique.sort()]
  }, [workspace?.assets])

  const visibleFiles = files.filter((file) => {
    if (selectedFolder === 'All files') return true
    return file.folder === selectedFolder
  })

  const handleSearch = async (event) => {
    event.preventDefault()
    const value = query.trim()

    if (!value) {
      setSearchResults(null)
      return
    }

    try {
      const response = await api.post('/api/workspace/search', { query: value })
      setSearchResults(response.data.assets)
      setMessage('')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Search unavailable')
    }
  }

  const clearSearch = () => {
    setQuery('')
    setSearchResults(null)
    setMessage('')
  }

  const openFile = async (asset) => {
    setLoadingId(asset.id)
    setMessage('')

    try {
      const response = await api.post(
        '/api/workspace/assets/' + asset.id + '/open'
      )

      setSelectedFile({
        ...response.data.asset,
        preview: response.data.preview,
      })

      await onRefresh()
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to open this file')
    } finally {
      setLoadingId('')
    }
  }

  const downloadFile = async (asset) => {
    setLoadingId(asset.id)
    setMessage('')

    try {
      const response = await api.post(
        '/api/workspace/assets/' + asset.id + '/download'
      )
      const download = response.data.download || {}
      const bytes = download.contentBase64
        ? Uint8Array.from(atob(download.contentBase64), (character) => character.charCodeAt(0))
        : new TextEncoder().encode(download.content || '')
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

      setMessage('Downloaded ' + (download.filename || asset.name) + '.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to download this file')
    } finally {
      setLoadingId('')
    }
  }

  const palette = isDark
    ? {
        page: 'bg-[#151a15] text-[#e9ebdf]', header: 'border-[#30392d] bg-[#1b211b]', panel: 'border-[#30392d] bg-[#1b211b]', panelSoft: 'border-[#30392d] bg-[#151a15]', text: 'text-[#e9ebdf]', muted: 'text-[#b0b7a9]', subtle: 'text-[#929b8b]', border: 'border-[#3c4738]', input: 'border-[#3c4738] bg-[#151a15] text-[#e9ebdf] placeholder:text-[#899284]', soft: 'bg-[#273027]', hover: 'hover:bg-[#273027]',
      }
    : {
        page: 'bg-[#f2f0e7] text-[#20281f]', header: 'border-[#d9d7ca] bg-[#fbfaf4]', panel: 'border-[#dfddcf] bg-[#fffef9]', panelSoft: 'border-[#dfddcf] bg-[#f0eee4]', text: 'text-[#20281f]', muted: 'text-[#596455]', subtle: 'text-[#727a6c]', border: 'border-[#d9d7ca]', input: 'border-[#c9cbbc] bg-[#fffef9] text-[#20281f] placeholder:text-[#7a8275]', soft: 'bg-[#ebe9de]', hover: 'hover:bg-[#ebe9de]',
      }

  return (
    <div className={`user-workspace-root min-h-screen ${palette.page}`} data-theme={theme}>
      <header className={`border-b ${palette.header}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="workspace-brand-mark flex h-11 w-11 items-center justify-center rounded-xl text-lg font-black shadow-lg">
              D
            </div>
            <div>
              <p className={`text-lg font-black tracking-[0.12em] ${palette.text}`}>
                DECOYDESK
              </p>
              <p className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${palette.subtle}`}>
                Workspace
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className={`text-[10px] uppercase tracking-[0.16em] ${palette.subtle}`}>
                Account
              </p>
              <p className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>{username}</p>
            </div>
            <button
              type="button"
              onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
              aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
              title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${palette.border} ${isDark ? 'bg-slate-800 text-slate-100 hover:bg-slate-700' : 'bg-white text-slate-700 hover:bg-slate-100'}`}
            >
              <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
              <span className="hidden sm:inline">{isDark ? 'Light mode' : 'Dark mode'}</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className={`rounded-xl border px-3 py-2 text-sm font-bold transition sm:px-4 ${palette.border} ${isDark ? 'bg-slate-900 text-slate-200 hover:bg-slate-800' : 'bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6 sm:px-7">
        <section className={`rounded-3xl border p-6 shadow-sm ${palette.panel}`}>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className={`text-[10px] font-black uppercase tracking-[0.22em] ${isDark ? 'text-cyan-300' : 'text-cyan-800'}`}>
                Personal workspace
              </p>
              <h1 className={`mt-2 text-3xl font-black tracking-tight ${isDark ? 'text-slate-100' : 'text-black'}`}>
                Your files
              </h1>
              <p className={`mt-2 max-w-2xl text-sm leading-6 ${palette.muted}`}>
                Open, review, search and organise the documents available to your account.
              </p>
            </div>

            <form onSubmit={handleSearch} className="flex w-full max-w-xl gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search files..."
                className={`min-w-0 flex-1 rounded-xl border px-4 py-3 text-sm outline-none transition focus:border-cyan-500 ${palette.input} ${isDark ? 'focus:bg-slate-950' : 'focus:bg-white'}`}
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                Search
              </button>
              {searchResults && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className={`rounded-xl border px-4 py-3 text-sm font-bold ${palette.border} ${isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-700'}`}
                >
                  Clear
                </button>
              )}
            </form>
          </div>
        </section>

        {message && (
          <div className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-semibold ${isDark ? 'border-amber-800 bg-amber-950/40 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            {message}
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
          <aside className={`rounded-2xl border p-4 shadow-sm ${palette.panel}`}>
            <p className={`px-3 text-[10px] font-black uppercase tracking-[0.18em] ${palette.subtle}`}>
              Folders
            </p>
            <div className="mt-3 space-y-1">
              {folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setSelectedFolder(folder)}
                  className={
                    'flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ' +
                    (selectedFolder === folder
                      ? 'bg-slate-900 text-white'
                      : `${palette.muted} ${palette.hover}`)
                  }
                >
                  <span>{folder}</span>
                  <span className="text-xs opacity-50">
                    {(workspace?.assets || []).filter((file) =>
                      folder === 'All files'
                        ? true
                        : file.folder === folder
                    ).length}
                  </span>
                </button>
              ))}
            </div>

            <div className={`mt-6 rounded-xl border p-4 ${palette.panelSoft}`}>
              <p className={`text-xs font-bold ${palette.text}`}>Workspace</p>
              <p className={`mt-1 text-xs leading-5 ${palette.muted}`}>
                Your account's available documents and files.
              </p>
            </div>
          </aside>

          <section className={`rounded-2xl border p-5 shadow-sm ${palette.panel}`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className={`text-[10px] font-black uppercase tracking-[0.18em] ${palette.subtle}`}>
                  {selectedFolder}
                </p>
                <h2 className={`mt-1 text-xl font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>
                  {visibleFiles.length} files
                </h2>
              </div>
              {searchResults && (
                <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${isDark ? 'bg-cyan-950 text-cyan-200' : 'bg-cyan-50 text-cyan-800'}`}>
                  Search results
                </span>
              )}
            </div>

            {visibleFiles.length ? (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visibleFiles.map((file) => (
                  <UserFileCard
                    key={file.id}
                    file={file}
                    isDark={isDark}
                    palette={palette}
                    loading={loadingId === file.id}
                    onOpen={() => openFile(file)}
                    onDownload={() => downloadFile(file)}
                  />
                ))}
              </div>
            ) : (
              <div className={`mt-5 rounded-2xl border border-dashed p-12 text-center ${palette.panelSoft} ${palette.border}`}>
                <p className={`text-sm font-bold ${palette.text}`}>No files found</p>
                <p className={`mt-2 text-xs ${palette.subtle}`}>
                  Try another folder or search term.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>

      {selectedFile && (
        <FileViewer
          file={selectedFile}
          isDark={isDark}
          onClose={() => setSelectedFile(null)}
          onDownload={() => downloadFile(selectedFile)}
        />
      )}
    </div>
  )
}

function UserFileCard({ file, loading, onOpen, onDownload, isDark, palette }) {
  const meta = TYPE_META[file.type] || { icon: '□', label: 'File' }

  return (
    <article className={`group rounded-2xl border p-4 transition duration-200 hover:-translate-y-1 hover:shadow-lg ${palette.panel} ${isDark ? 'hover:border-slate-600' : 'hover:border-slate-300'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className={`flex h-12 w-12 items-center justify-center rounded-xl text-lg font-black ${isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
          {meta.icon}
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>
          {meta.label}
        </span>
      </div>

      <h3 className={`mt-5 truncate text-base font-black ${isDark ? 'text-slate-100' : 'text-black'}`} title={file.name}>
        {file.name}
      </h3>
      <p className={`mt-1 text-xs ${palette.muted}`}>
        {file.folder || 'General'} · {getFileDescription(file.name, file.type)}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onOpen}
          disabled={loading}
          className="rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Opening…' : 'Open'}
        </button>
        <button
          type="button"
          onClick={onDownload}
          disabled={loading}
          className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition disabled:opacity-50 ${isDark ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
        >
          Download
        </button>
      </div>
    </article>
  )
}

function getFileDescription(fileName, type) {
  const name = String(fileName || '').toLowerCase()
  const descriptions = {
    'payroll.xlsx': 'September payroll register with deductions and net pay',
    'employee_list.xlsx': 'Staff directory, departments and reporting managers',
    'financial_report.pdf': 'Quarterly revenue, cost and receivables review',
    'project_report.pdf': 'Release status, dependencies and owner actions',
    'credentials.txt': 'Service-account notes and vault references',
    'backup_documents.zip': 'Project records and supporting working documents',
    'access_log.txt': 'Timestamped gateway access and activity records',
    'api_configuration.txt': 'Staging endpoint, retries and client settings',
    'backup_manifest.zip': 'Inventory and recovery checklist archive',
    'client_contracts.docx': 'Service agreement, renewal terms and review record',
    'compliance_report.pdf': 'Control sample, exceptions and owner follow-ups',
    'incident_report.pdf': 'Incident timeline and corrective actions',
    'network_architecture.pptx': 'Five-slide network, traffic and recovery review',
    'project_timeline.xlsx': 'Release milestones, owners and due dates',
    'quarterly_budget.xlsx': 'Budget versus actual spend by cost centre',
    'system_inventory.xlsx': 'Hardware inventory, sites and audit dates',
    'vendor_list.xlsx': 'Approved suppliers, service owners and renewal dates',
  }
  return descriptions[name] || ({
    SPREADSHEET: 'Business register with owners, dates and status',
    PDF: 'Report with supporting notes and review details',
    DOCX: 'Formatted business document for internal review',
    PPTX: 'Presentation with key points and follow-up actions',
    TEXT: 'Configuration notes and operational records',
    ARCHIVE: 'Archive of related operational documents',
  }[type] || 'Working document')
}

function FileViewer({ file, isDark, onClose, onDownload }) {
  const preview = file.preview
  const meta = TYPE_META[file.type] || { label: 'File' }
  const palette = isDark
    ? { panel: 'border-slate-800 bg-slate-900', text: 'text-slate-100', muted: 'text-slate-400', border: 'border-slate-700', soft: 'bg-slate-950' }
    : { panel: 'border-slate-200 bg-white', text: 'text-slate-950', muted: 'text-slate-600', border: 'border-slate-200', soft: 'bg-slate-50' }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <section className={`flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border shadow-2xl ${palette.panel}`}>
        <header className={`flex items-center justify-between gap-4 border-b px-5 py-4 ${palette.border}`}>
          <div className="min-w-0">
            <p className={`text-[10px] font-black uppercase tracking-[0.18em] ${palette.muted}`}>
              {meta.label}
            </p>
            <h2 className={`mt-1 truncate text-xl font-black ${palette.text}`}>
              {file.name}
            </h2>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={onDownload}
              className={`rounded-xl border px-3 py-2 text-sm font-bold ${palette.border} ${isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white"
            >
              Close
            </button>
          </div>
        </header>

        <div className={`min-h-0 overflow-auto p-5 ${palette.soft}`}>
          {preview?.format === 'SPREADSHEET' && (
            <SpreadsheetPreview
              title={preview.title}
              subtitle={preview.subtitle}
              metadata={preview.metadata}
              columns={preview.columns}
              rows={preview.rows}
              footer={preview.footer}
            />
          )}
          {preview?.format === 'DOCUMENT' && (
            <DocumentPreview
              title={preview.title}
              subtitle={preview.subtitle}
              metadata={preview.metadata}
              sections={preview.sections}
              paragraphs={preview.paragraphs}
              columns={preview.columns}
              rows={preview.rows}
              tableTitle={preview.tableTitle}
              footer={preview.footer}
              fileType={file.type}
            />
          )}
          {preview?.format === 'PRESENTATION' && (
            <PresentationPreview
              title={preview.title}
              subtitle={preview.subtitle}
              metadata={preview.metadata}
              slides={preview.slides}
            />
          )}
          {preview?.format === 'TEXT' && (
            <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="ml-2 text-xs font-semibold text-slate-600">{file.name}</span>
              </div>
              <pre className="overflow-auto p-6 text-sm leading-7 text-slate-800">{preview.content}</pre>
            </div>
          )}
          {preview?.format === 'ARCHIVE' && (
            <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Archive contents</p>
                <p className="mt-1 text-lg font-black text-slate-900">{preview.entries?.length || 0} items</p>
              </div>
              <div className="divide-y divide-slate-100">
                {preview.entries?.map((entry) => (
                  <div key={entry} className="flex items-center gap-3 px-5 py-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-sm font-black text-slate-700">
                      {entry.toLowerCase().endsWith('.xlsx') ? 'X' : entry.toLowerCase().endsWith('.pdf') ? 'P' : entry.toLowerCase().endsWith('.docx') ? 'W' : 'T'}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{entry}</p>
                      <p className="mt-0.5 text-xs text-slate-500">File in archive</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function SpreadsheetPreview({ title, subtitle, metadata, columns, rows, footer }) {
  const isDark = (() => { try { return localStorage.getItem('decoydesk_user_theme') === 'dark' } catch { return false } })()
  const palette = isDark
    ? { panel: 'border-slate-700 bg-slate-900', head: 'bg-slate-800 text-slate-300', text: 'text-slate-200', border: 'border-slate-700', muted: 'text-slate-400', soft: 'bg-slate-950' }
    : { panel: 'border-slate-200 bg-white', head: 'bg-slate-100 text-slate-600', text: 'text-slate-800', border: 'border-slate-200', muted: 'text-slate-500', soft: 'bg-slate-50' }
  return (
    <div className={`mx-auto max-w-6xl overflow-hidden rounded-xl border shadow-sm ${palette.panel}`}>
      <div className={`border-b px-5 py-5 ${palette.border} ${palette.soft}`}>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.17em] text-emerald-600">
          <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1">Excel workbook</span>
          <span>{rows?.length || 0} records</span>
        </div>
        <h3 className={`mt-3 text-2xl font-black ${palette.text}`}>{title || 'Workbook'}</h3>
        {subtitle && <p className={`mt-1 text-sm ${palette.muted}`}>{subtitle}</p>}
        {metadata && (
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {Object.entries(metadata).map(([key, value]) => (
              <p key={key} className={`text-xs ${palette.muted}`}>
                <span className="font-bold">{key.replace(/([A-Z])/g, ' $1')}:</span> {value}
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="overflow-auto">
        <table className="min-w-full text-left text-sm">
          <thead className={`text-xs uppercase tracking-wide ${palette.head}`}>
            <tr>{columns?.map((column) => <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>)}</tr>
          </thead>
          <tbody>
            {rows?.map((row, index) => (
              <tr key={index} className={`border-t ${palette.border} ${index % 2 ? palette.soft : ''}`}>
                {row.map((cell, cellIndex) => <td key={cellIndex} className={`whitespace-nowrap px-4 py-3 ${palette.text}`}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && <div className={`border-t px-5 py-3 text-xs ${palette.border} ${palette.muted}`}>{footer}</div>}
    </div>
  )
}

function DocumentPreview({ title, subtitle, metadata, sections, paragraphs, columns, rows, tableTitle, footer, fileType }) {
  const isDark = (() => { try { return localStorage.getItem('decoydesk_user_theme') === 'dark' } catch { return false } })()
  const theme = isDark
    ? { paper: 'border-slate-700 bg-slate-900', title: 'text-slate-100', body: 'text-slate-300', muted: 'text-slate-400', line: 'border-slate-700', tableHead: 'bg-slate-800 text-slate-300' }
    : { paper: 'border-slate-200 bg-white', title: 'text-slate-950', body: 'text-slate-700', muted: 'text-slate-500', line: 'border-slate-200', tableHead: 'bg-slate-100 text-slate-700' }
  return (
    <article className={`mx-auto max-w-4xl rounded-md border px-8 py-10 shadow-md sm:px-12 sm:py-14 ${theme.paper}`}>
      <header className={`border-b-2 pb-5 ${theme.line}`}>
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-blue-600">{fileType === 'DOCX' ? 'Word document' : 'PDF report'}</p>
        <h3 className={`mt-3 text-3xl font-black leading-tight ${theme.title}`}>{title}</h3>
        {subtitle && <p className={`mt-2 text-sm ${theme.muted}`}>{subtitle}</p>}
        {metadata && (
          <dl className="mt-5 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {Object.entries(metadata).map(([key, value]) => (
              <div key={key} className="flex gap-2 text-xs">
                <dt className={`min-w-28 font-bold ${theme.muted}`}>{key.replace(/([A-Z])/g, ' $1')}</dt>
                <dd className={theme.body}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>
      <div className={`mt-7 space-y-5 text-sm leading-7 ${theme.body}`}>
        {sections?.map((section, index) => (
          <section key={section.heading || index}>
            {section.heading && <h4 className={`mb-2 text-base font-black ${theme.title}`}>{section.heading}</h4>}
            {section.text && <p>{section.text}</p>}
            {section.paragraphs?.map((paragraph) => <p key={paragraph} className="mt-2">{paragraph}</p>)}
          </section>
        ))}
        {paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {columns?.length > 0 && rows?.length > 0 && (
        <section className="mt-8">
          <h4 className={`mb-3 text-sm font-black ${theme.title}`}>{tableTitle || 'Supporting schedule'}</h4>
          <div className="overflow-auto">
            <table className="min-w-full text-left text-xs">
              <thead className={theme.tableHead}><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr></thead>
              <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex} className={`border-b ${theme.line}`}>{row.map((cell, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-3 py-2">{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
      {footer && <footer className={`mt-10 border-t pt-4 text-xs ${theme.line} ${theme.muted}`}>{footer}</footer>}
      <div className={`mt-8 flex items-center justify-between border-t pt-3 text-[10px] uppercase tracking-wide ${theme.line} ${theme.muted}`}>
        <span>Internal circulation</span>
        <span>{fileType === 'DOCX' ? 'DOCX' : 'PDF'} • Page preview</span>
      </div>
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
      <div className="grid gap-5 lg:grid-cols-2">
        {(slides || []).map((slide, index) => (
          <article key={slide.title || index} className="aspect-[16/9] overflow-hidden rounded-xl border border-slate-300 bg-white shadow-md">
            <div className={`h-2 ${index === 0 ? 'bg-blue-950' : 'bg-cyan-700'}`} />
            <div className="flex h-full flex-col p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Operations review</span>
                <span className="text-xs font-bold text-slate-400">{String(index + 1).padStart(2, '0')}</span>
              </div>
              <h4 className="mt-5 text-xl font-black leading-tight text-slate-950 sm:text-2xl">{slide.title}</h4>
              <ul className="mt-4 space-y-2 overflow-auto text-sm leading-5 text-slate-700">
                {(slide.bullets || []).map((bullet) => <li key={bullet} className="flex gap-2"><span className="mt-1 text-cyan-700">•</span><span>{bullet}</span></li>)}
              </ul>
              <p className="mt-auto pt-3 text-[10px] uppercase tracking-wide text-slate-400">Platform Engineering • Internal</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

export default UserWorkspace
