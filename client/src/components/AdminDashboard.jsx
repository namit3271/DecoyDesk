import { useEffect, useState } from 'react'
import { formatSessionId } from './dashboardUtils'

const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

function AdminDashboard({ data, sessionId, onRefresh, onNavigate }) {
  const admin = data?.admin || {}
  const global = data?.global || {}
  const session = data?.session || {}
  const [light, setLight] = useState(() =>
    typeof document !== 'undefined' &&
    document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light'
  )

  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const syncTheme = () => setLight(root.getAttribute('data-admin-theme') === 'light')
    syncTheme()
    const observer = new MutationObserver(syncTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  const panel = light
    ? 'border-slate-200 bg-white'
    : 'border-slate-800 bg-slate-900/70'
  const text = light ? 'text-slate-950' : 'text-slate-100'
  const muted = light ? 'text-slate-600' : 'text-slate-400'
  const distribution = global.riskDistribution || []
  const riskCounts = Object.fromEntries(distribution.map((item) => [item.level, Number(item.count) || 0]))
  const sessionTotal = RISK_LEVELS.reduce((sum, level) => sum + (riskCounts[level] || 0), 0)
  const attentionRequired = session.risk_level === 'HIGH' ||
    session.risk_level === 'CRITICAL' ||
    session.mode === 'DECEPTION'

  const metrics = [
    {
      label: 'Active sessions',
      value: global.activeSessions ?? 0,
      helper: 'Currently connected',
      tone: 'cyan',
    },
    {
      label: 'Open alerts',
      value: global.openAlerts ?? 0,
      helper: 'Awaiting review',
      tone: Number(global.openAlerts) > 0 ? 'amber' : 'green',
    },
    {
      label: 'High-risk sessions',
      value: global.highRiskSessions ?? 0,
      helper: 'High or critical risk',
      tone: Number(global.highRiskSessions) > 0 ? 'red' : 'green',
    },
    {
      label: 'Detections · 24h',
      value: global.detections24h ?? 0,
      helper: 'Rule matches recorded',
      tone: Number(global.detections24h) > 0 ? 'purple' : 'cyan',
    },
  ]

  const metricTone = {
    cyan: light ? 'border-sky-200 bg-sky-50' : 'border-sky-900/60 bg-sky-950/35',
    green: light ? 'border-emerald-200 bg-emerald-50' : 'border-emerald-900/60 bg-emerald-950/25',
    amber: light ? 'border-amber-200 bg-amber-50' : 'border-amber-900/60 bg-amber-950/25',
    red: light ? 'border-rose-200 bg-rose-50' : 'border-rose-900/60 bg-rose-950/25',
    purple: light ? 'border-violet-200 bg-violet-50' : 'border-violet-900/60 bg-violet-950/25',
  }
  const metricNumber = {
    cyan: light ? 'text-sky-900' : 'text-sky-200',
    green: light ? 'text-emerald-900' : 'text-emerald-200',
    amber: light ? 'text-amber-900' : 'text-amber-200',
    red: light ? 'text-rose-900' : 'text-rose-200',
    purple: light ? 'text-violet-900' : 'text-violet-200',
  }

  return (
    <div className="space-y-5">
      <section className={`relative overflow-hidden rounded-3xl border p-6 sm:p-8 ${light ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-950'}`}>
        <div className={`pointer-events-none absolute inset-y-0 right-0 w-1/2 ${light ? 'bg-gradient-to-l from-orange-50 to-transparent' : 'bg-gradient-to-l from-orange-950/50 to-transparent'}`} />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-orange-500">
                Administrator
              </span>
              <span className={`rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wide ${light ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-emerald-900 bg-emerald-950/50 text-emerald-300'}`}>
                <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Operations overview
              </span>
            </div>
            <h1 className={`text-3xl font-black tracking-tight sm:text-4xl ${text}`}>Command Center</h1>
            <p className={`mt-3 max-w-2xl text-sm leading-6 ${muted}`}>
              One place to review live sessions, investigate alerts and open the controls that need attention.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className={`relative shrink-0 rounded-xl px-5 py-3 text-sm font-black transition ${light ? 'bg-slate-950 text-white hover:bg-slate-800' : 'bg-white text-slate-950 hover:bg-slate-200'}`}
          >
            Refresh overview <span aria-hidden="true" className="ml-2">↻</span>
          </button>
        </div>
      </section>

      <section className={`grid gap-3 rounded-2xl border p-4 sm:grid-cols-2 xl:grid-cols-4 ${panel}`}>
        <SessionFact label="Current session" value={formatSessionId(sessionId)} light={light} />
        <SessionFact label="Risk score" value={Number(session.risk_score ?? 0) + ' / 100'} light={light} />
        <SessionFact label="Risk level" value={session.risk_level || 'UNKNOWN'} light={light} status={session.risk_level} />
        <SessionFact label="Response mode" value={session.mode || 'UNKNOWN'} light={light} status={session.mode} />
      </section>

      {attentionRequired && (
        <section className={`rounded-2xl border p-4 sm:p-5 ${light ? 'border-amber-300 bg-amber-50' : 'border-amber-900/70 bg-amber-950/25'}`}>
          <p className={`text-sm font-black ${light ? 'text-amber-950' : 'text-amber-200'}`}>
            This administrator session needs review
          </p>
          <p className={`mt-1 text-sm leading-6 ${light ? 'text-amber-900' : 'text-amber-100/75'}`}>
            Review the session and its evidence before changing security settings. A role label alone is not a risk signal.
          </p>
          <button type="button" onClick={() => onNavigate('sessions')} className="mt-3 rounded-lg bg-amber-500 px-3 py-2 text-xs font-black text-amber-950 hover:bg-amber-400">
            Review sessions
          </button>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article key={metric.label} className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 ${metricTone[metric.tone]}`}>
            <div className="flex items-start justify-between gap-3">
              <p className={`text-xs font-bold ${muted}`}>{metric.label}</p>
              <span className={`h-2 w-2 rounded-full ${metric.tone === 'red' ? 'bg-rose-500' : metric.tone === 'amber' ? 'bg-amber-500' : metric.tone === 'purple' ? 'bg-violet-500' : metric.tone === 'green' ? 'bg-emerald-500' : 'bg-sky-500'}`} />
            </div>
            <p className={`mt-4 text-4xl font-black tracking-tight ${metricNumber[metric.tone]}`}>{metric.value}</p>
            <p className={`mt-2 text-xs ${muted}`}>{metric.helper}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className={`rounded-2xl border p-5 sm:p-6 ${panel}`}>
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-500">Alert queue</p>
              <h2 className={`mt-2 text-xl font-black ${text}`}>Latest security alerts</h2>
              <p className={`mt-1 text-sm ${muted}`}>Recent system-wide items that may need action.</p>
            </div>
            <button type="button" onClick={() => onNavigate('security')} className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-bold ${light ? 'border-slate-300 text-slate-800 hover:bg-slate-100' : 'border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
              Open security center
            </button>
          </div>
          {(global.recentSystemAlerts || []).length > 0 ? (
            <div className="space-y-3">
              {global.recentSystemAlerts.slice(0, 3).map((alert) => {
                const severity = String(alert.severity || 'LOW').toUpperCase()
                const severityStyle = severity === 'CRITICAL' || severity === 'HIGH'
                  ? light ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-rose-900 bg-rose-950/30 text-rose-200'
                  : severity === 'MEDIUM'
                    ? light ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-amber-900 bg-amber-950/30 text-amber-200'
                    : light ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-slate-700 bg-slate-950 text-slate-300'
                return (
                  <article key={alert.id} className={`rounded-xl border p-4 ${light ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/70'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${severityStyle}`}>{severity}</span>
                      <span className={`text-[10px] font-bold uppercase tracking-wide ${muted}`}>{alert.status || 'OPEN'}</span>
                      {alert.username && <span className={`ml-auto text-xs ${muted}`}>{alert.username}</span>}
                    </div>
                    <h3 className={`mt-2 text-sm font-bold ${text}`}>{alert.title || 'Security alert'}</h3>
                    <p className={`mt-1 text-xs leading-5 ${muted}`}>{alert.message || 'No additional alert details.'}</p>
                    <p className={`mt-2 text-[10px] ${muted}`}>{alert.created_at ? new Date(alert.created_at).toLocaleString() : ''}</p>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className={`rounded-xl border border-dashed p-8 text-center ${light ? 'border-slate-300' : 'border-slate-700'}`}>
              <div className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full ${light ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-950 text-emerald-300'}`} aria-hidden="true">✓</div>
              <p className={`mt-3 text-sm font-bold ${text}`}>No recent alerts</p>
              <p className={`mt-1 text-xs ${muted}`}>New system alerts will appear here when detections are recorded.</p>
            </div>
          )}
        </div>

        <div className={`rounded-2xl border p-5 sm:p-6 ${panel}`}>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-500">Session risk</p>
          <h2 className={`mt-2 text-xl font-black ${text}`}>Live risk distribution</h2>
          <p className={`mt-1 text-sm ${muted}`}>Current active sessions grouped by risk level.</p>
          <div className="mt-6 space-y-5">
            {RISK_LEVELS.map((level) => {
              const count = riskCounts[level] || 0
              const percent = sessionTotal ? (count / sessionTotal) * 100 : 0
              const fill = level === 'CRITICAL' ? 'bg-rose-500' : level === 'HIGH' ? 'bg-orange-500' : level === 'MEDIUM' ? 'bg-amber-400' : 'bg-emerald-500'
              const labelColor = level === 'CRITICAL' || level === 'HIGH'
                ? light ? 'text-rose-700' : 'text-rose-300'
                : level === 'MEDIUM'
                  ? light ? 'text-amber-800' : 'text-amber-200'
                  : light ? 'text-emerald-800' : 'text-emerald-300'
              return (
                <div key={level}>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <span className={`text-xs font-black uppercase tracking-wide ${labelColor}`}>{level}</span>
                    <span className={`text-sm font-black ${text}`}>{count}</span>
                  </div>
                  <div className={`h-2 overflow-hidden rounded-full ${light ? 'bg-slate-100' : 'bg-slate-800'}`}>
                    <div className={`h-full rounded-full transition-all ${fill}`} style={{ width: percent + '%' }} />
                  </div>
                </div>
              )
            })}
          </div>
          <div className={`mt-6 rounded-xl border p-4 ${light ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/70'}`}>
            <p className={`text-xs font-bold ${text}`}>{admin.activeUsers ?? 0} enabled accounts <span className={muted}>/ {admin.totalUsers ?? 0} total</span></p>
            <p className={`mt-1 text-xs ${muted}`}>Account changes and detection policies are managed in Administration.</p>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className={`text-lg font-black ${text}`}>Go to a task</h2>
          <p className={`mt-1 text-sm ${muted}`}>Keep the homepage focused; detailed tools stay in their own modules.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <QuickLink light={light} title="Session Monitor" description="Inspect active sessions, modes and risk context." tag="INVESTIGATE" onClick={() => onNavigate('sessions')} />
          <QuickLink light={light} title="Security Center" description="Review alerts, detections and investigation evidence." tag="DETECT" onClick={() => onNavigate('security')} />
          <QuickLink light={light} title="Administration" description="Manage accounts, rules, assets and policies." tag="CONFIGURE" onClick={() => onNavigate('admin')} />
        </div>
      </section>
    </div>
  )
}

function SessionFact({ label, value, light, status }) {
  const statusClass = status === 'CRITICAL' || status === 'HIGH' || status === 'DECEPTION'
    ? light ? 'text-rose-700' : 'text-rose-300'
    : status === 'MEDIUM' || status === 'MONITORED'
      ? light ? 'text-amber-800' : 'text-amber-200'
      : light ? 'text-slate-950' : 'text-white'
  return (
    <div className={`min-w-0 rounded-xl px-3 py-2 ${light ? 'bg-slate-50' : 'bg-slate-950/80'}`}>
      <p className={`text-[10px] font-bold uppercase tracking-[0.16em] ${light ? 'text-slate-500' : 'text-slate-500'}`}>{label}</p>
      <p className={`mt-1 truncate text-sm font-black ${statusClass}`} title={String(value)}>{value}</p>
    </div>
  )
}

function QuickLink({ light, title, description, tag, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group rounded-2xl border p-5 text-left transition hover:-translate-y-0.5 ${light ? 'border-slate-200 bg-white hover:border-orange-300 hover:shadow-lg' : 'border-slate-800 bg-slate-900/70 hover:border-orange-800 hover:bg-slate-900'}`}
    >
      <span className="text-[10px] font-black tracking-[0.18em] text-orange-500">{tag}</span>
      <h3 className={`mt-3 text-base font-black ${light ? 'text-slate-950' : 'text-white'}`}>{title}</h3>
      <p className={`mt-2 text-sm leading-5 ${light ? 'text-slate-600' : 'text-slate-400'}`}>{description}</p>
      <span className={`mt-4 inline-flex items-center gap-2 text-xs font-black ${light ? 'text-slate-900' : 'text-slate-100'}`}>
        Open module <span className="transition group-hover:translate-x-1" aria-hidden="true">→</span>
      </span>
    </button>
  )
}

export default AdminDashboard
