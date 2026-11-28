import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'

const panel = 'rounded-2xl border border-slate-800 bg-slate-950/60 p-5'
const muted = 'text-xs text-slate-500'

function formatTime(value) {
  if (!value) return '—'
  const date = new Date(value.includes?.('Z') || value.includes?.('+') ? value : value.replace(' ', 'T') + 'Z')
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function Pill({ children, tone = 'slate' }) {
  const tones = {
    green: 'border-emerald-800 bg-emerald-950/30 text-emerald-300',
    red: 'border-red-800 bg-red-950/30 text-red-300',
    amber: 'border-amber-800 bg-amber-950/30 text-amber-300',
    purple: 'border-purple-800 bg-purple-950/30 text-purple-300',
    slate: 'border-slate-700 bg-slate-900 text-slate-300',
  }
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${tones[tone] || tones.slate}`}>{children}</span>
}

function SecurityInvestigation() {
  const [data, setData] = useState({ activity: [], alerts: [], sessions: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [eventFilter, setEventFilter] = useState('ALL')
  const [alertFilter, setAlertFilter] = useState('ALL')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.get('/api/admin/security-investigation?limit=300')
      setData({
        activity: response.data.activity || [],
        alerts: response.data.alerts || [],
        sessions: response.data.sessions || [],
      })
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load security investigation data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const filteredActivity = useMemo(() => {
    const query = search.trim().toLowerCase()
    return data.activity.filter((item) => {
      const matchesType = eventFilter === 'ALL' || (eventFilter === 'LOGIN' ? item.action.startsWith('LOGIN_') : item.action === eventFilter)
      const haystack = [item.username, item.sourceIp, item.action, item.session_id, item.target_id, item.userAgent, JSON.stringify(item.details || {})].join(' ').toLowerCase()
      return matchesType && (!query || haystack.includes(query))
    })
  }, [data.activity, eventFilter, search])

  const filteredAlerts = data.alerts.filter((alert) => alertFilter === 'ALL' || alert.status === alertFilter)

  const failedLogins = data.activity.filter((item) => item.action === 'LOGIN_FAILED').length
  const successfulLogins = data.activity.filter((item) => item.action === 'LOGIN_SUCCESS').length
  const openAlerts = data.alerts.filter((item) => item.status === 'OPEN').length

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-cyan-900/50 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.13),transparent_34%),linear-gradient(135deg,#071622,#090d18)] p-6 shadow-xl">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-cyan-300">SOC · Unified evidence</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-white">Security Investigation</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Correlate account identity, source IP, login outcome, timestamps, sessions and related alerts from one admin view. Evidence is read-only here.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className="rounded-xl border border-cyan-800 px-4 py-2.5 text-xs font-black text-cyan-200 hover:bg-cyan-950/40 disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh evidence'}</button>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-800 bg-red-950/30 p-4 text-sm text-red-200">{error}</div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Login failures (loaded)" value={failedLogins} tone="red" />
        <Metric label="Successful logins (loaded)" value={successfulLogins} tone="green" />
        <Metric label="Open alerts" value={openAlerts} tone="amber" />
        <Metric label="Sessions (loaded)" value={data.sessions.length} tone="purple" />
      </div>

      <section className={panel}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-lg font-black text-white">Authentication & audit timeline</h2>
            <p className={`mt-1 ${muted}`}>Latest {data.activity.length} audit records · password values are never displayed.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(180px,1fr)_200px]">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username, IP, session…" aria-label="Search investigation evidence" className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-600" />
            <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} aria-label="Filter audit events" className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">
              <option value="ALL">All audit events</option>
              <option value="LOGIN">Login events only</option>
              <option value="LOGIN_FAILED">Failed logins</option>
              <option value="LOGIN_SUCCESS">Successful logins</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead><tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Timestamp</th><th className="px-3 py-3">Account</th><th className="px-3 py-3">Source IP</th><th className="px-3 py-3">Outcome / action</th><th className="px-3 py-3">Session</th><th className="px-3 py-3">Related alerts</th></tr></thead>
            <tbody>
              {filteredActivity.map((item) => {
                const relatedAlerts = data.alerts.filter((alert) => item.session_id && alert.session_id === item.session_id)
                const login = item.action.startsWith('LOGIN_')
                const tone = item.action === 'LOGIN_SUCCESS' ? 'green' : item.action === 'LOGIN_FAILED' ? 'red' : item.action.includes('MFA') ? 'purple' : 'slate'
                return <tr key={item.id} className="border-b border-slate-900 align-top hover:bg-slate-900/40">
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-400">{formatTime(item.created_at)}</td>
                  <td className="px-3 py-3"><p className="text-sm font-bold text-white">{item.username}</p><p className={muted}>{item.target_type || '—'}{item.target_id ? ` · ${item.target_id}` : ''}</p></td>
                  <td className="px-3 py-3 font-mono text-xs text-cyan-200">{item.sourceIp}</td>
                  <td className="px-3 py-3"><Pill tone={tone}>{item.action}</Pill>{login && <p className={`mt-1 ${muted}`}>{item.action === 'LOGIN_SUCCESS' ? 'Authenticated' : 'Rejected'}{item.details?.mfaVerified ? ' · MFA verified' : ''}</p>}{item.userAgent && <p className="mt-1 max-w-[240px] truncate text-[10px] text-slate-600" title={item.userAgent}>{item.userAgent}</p>}</td>
                  <td className="px-3 py-3"><p className="font-mono text-xs text-slate-300">{item.session_id || 'No session created'}</p>{item.session_is_simulation === 1 && <div className="mt-1"><Pill tone="purple">Simulation</Pill></div>}{item.session_status && <p className={`mt-1 ${muted}`}>{item.session_role} · {item.session_status}{item.session_risk_level ? ` · ${item.session_risk_level}` : ''}</p>}</td>
                  <td className="px-3 py-3">{relatedAlerts.length ? <div className="space-y-1">{relatedAlerts.slice(0, 2).map((alert) => <div key={alert.id} className="max-w-[220px]"><Pill tone={alert.status === 'OPEN' ? 'amber' : 'slate'}>{alert.severity} · {alert.status}</Pill><p className="mt-1 text-xs text-slate-300">{alert.title}</p></div>)}</div> : <span className={muted}>No session-linked alert</span>}</td>
                </tr>
              })}
              {!filteredActivity.length && <tr><td colSpan="6" className="px-3 py-10 text-center text-sm text-slate-500">{loading ? 'Loading evidence…' : 'No records match the selected filters.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={panel}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="text-lg font-black text-white">Related security alerts</h2><p className={`mt-1 ${muted}`}>Alerts are linked to their originating session and account.</p></div>
          <select value={alertFilter} onChange={(e) => setAlertFilter(e.target.value)} aria-label="Filter alert status" className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"><option value="ALL">All statuses</option><option value="OPEN">Open</option><option value="ACKNOWLEDGED">Acknowledged</option><option value="CLOSED">Closed</option></select>
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-2">
          {filteredAlerts.map((alert) => <article key={alert.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold text-white">{alert.title}</p><Pill tone={alert.status === 'OPEN' ? 'amber' : 'slate'}>{alert.severity} · {alert.status}</Pill></div>
            <p className="mt-2 text-sm leading-5 text-slate-400">{alert.message}</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500"><span>Account: <strong className="text-slate-300">{alert.username}</strong></span>{alert.is_simulation === 1 && <Pill tone="purple">Simulation</Pill>}<span>Session: <code className="text-cyan-200">{alert.session_id}</code></span><span>{formatTime(alert.created_at)}</span><span>Detection #{alert.detection_id ?? '—'}</span></div>
          </article>)}
          {!filteredAlerts.length && <p className="py-6 text-sm text-slate-500">{loading ? 'Loading alerts…' : 'No alerts match this status filter.'}</p>}
        </div>
      </section>

      <section className={panel}>
        <h2 className="text-lg font-black text-white">Recent sessions</h2>
        <p className={`mt-1 ${muted}`}>Use the session ID to correlate a login event with subsequent activity and alerts.</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[800px] text-left"><thead><tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Account</th><th className="px-3 py-3">Role / state</th><th className="px-3 py-3">Risk</th><th className="px-3 py-3">Started</th><th className="px-3 py-3">Last activity</th><th className="px-3 py-3">Session ID</th></tr></thead><tbody>{data.sessions.map((session) => <tr key={session.id} className="border-b border-slate-900"><td className="px-3 py-3 text-sm font-bold text-white"><span>{session.username}</span>{session.is_simulation === 1 && <span className="ml-2"><Pill tone="purple">Simulation</Pill></span>}</td><td className="px-3 py-3 text-xs text-slate-300">{session.role} · {session.status} · {session.mode}</td><td className="px-3 py-3"><Pill tone={session.risk_level === 'HIGH' || session.risk_level === 'CRITICAL' ? 'red' : session.risk_level === 'MEDIUM' ? 'amber' : 'green'}>{session.risk_level} · {session.risk_score}</Pill></td><td className="whitespace-nowrap px-3 py-3 text-xs text-slate-400">{formatTime(session.started_at)}</td><td className="whitespace-nowrap px-3 py-3 text-xs text-slate-400">{formatTime(session.last_activity_at)}</td><td className="px-3 py-3 font-mono text-xs text-cyan-200">{session.id}</td></tr>)}{!data.sessions.length && <tr><td colSpan="6" className="px-3 py-8 text-center text-sm text-slate-500">No sessions found.</td></tr>}</tbody></table></div>
      </section>
      <p className="text-[10px] leading-5 text-slate-600">Investigation is limited to the most recent 300 audit records, alerts and sessions. A failed login may have no session by design; its IP and username come from the authentication audit record. IP addresses are signals, not proof of a person's identity.</p>
    </div>
  )
}

function Metric({ label, value, tone }) {
  const border = tone === 'red' ? 'border-red-900/60' : tone === 'green' ? 'border-emerald-900/60' : tone === 'amber' ? 'border-amber-900/60' : 'border-purple-900/60'
  return <div className={`rounded-2xl border ${border} bg-slate-950/60 p-4`}><p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</p><p className="mt-2 text-3xl font-black text-white">{value}</p></div>
}

export default SecurityInvestigation
