import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js'
import { useEffect, useState } from 'react'
import { Bar, Line } from 'react-chartjs-2'

ChartJS.register(
  CategoryScale,
  LinearScale,
  Filler,
  Legend,
  LineElement,
  PointElement,
  BarElement,
  Title,
  Tooltip
)

export function MetricCard({ label, value, detail, tone = 'cyan', icon }) {
  const toneClasses = {
    cyan: 'border-cyan-900/50 bg-cyan-950/20 text-cyan-200',
    green: 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300',
    amber: 'border-amber-900/50 bg-amber-950/20 text-amber-300',
    red: 'border-red-900/50 bg-red-950/20 text-red-300',
    purple: 'border-purple-900/50 bg-purple-950/20 text-purple-300',
    slate: 'border-slate-800 bg-slate-950 text-slate-200',
  }
  const [lightMode, setLightMode] = useState(() =>
    typeof document !== 'undefined' &&
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )

  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  const lightTone = {
    cyan: 'border-sky-200 bg-sky-50 text-sky-800',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    red: 'border-rose-200 bg-rose-50 text-rose-800',
    purple: 'border-violet-200 bg-violet-50 text-violet-800',
    slate: 'border-slate-300 bg-white text-slate-800',
  }

  return (
    <article
      className={`rounded-2xl border p-5 shadow-lg ${lightMode ? lightTone[tone] || lightTone.slate : toneClasses[tone] || toneClasses.slate}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-[0.2em] ${lightMode ? 'text-slate-600' : 'text-slate-500'}`}>
            {label}
          </p>
          <p className={`mt-3 text-3xl font-black tracking-tight ${lightMode ? 'text-slate-900' : ''}`}>{value}</p>
          <p className={`mt-1 text-xs ${lightMode ? 'text-slate-700' : 'text-slate-500'}`}>{detail}</p>
        </div>
        {icon && (
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/5 bg-white/[0.03] text-lg">
            {icon}
          </div>
        )}
      </div>
    </article>
  )
}

export function SectionCard({
  id,
  eyebrow,
  title,
  description,
  actions,
  children,
  className = '',
}) {
  const [lightMode, setLightMode] = useState(() =>
    typeof document !== 'undefined' &&
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )

  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  return (
    <section
      id={id}
      className={`scroll-mt-4 rounded-3xl border p-6 shadow-xl backdrop-blur ${lightMode ? 'border-slate-300 bg-white' : 'border-slate-800/90 bg-slate-900/75'} ${className}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          {eyebrow && (
            <p className={`text-[10px] font-bold uppercase tracking-[0.22em] ${lightMode ? 'text-cyan-800' : 'text-cyan-400'}`}>
              {eyebrow}
            </p>
          )}
          <h2 className="admin-section-title mt-2 text-xl font-black tracking-tight">
            {title}
          </h2>
          {description && (
            <p className={`mt-2 max-w-3xl text-sm leading-6 ${lightMode ? 'text-slate-600' : 'text-slate-400'}`}>
              {description}
            </p>
          )}
        </div>
        {actions}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </section>
  )
}

export function RiskScoreCard({ score, level, mode, compact = false }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  const safeScore = Math.max(0, Math.min(Number(score) || 0, 100))
  const levelClass = lightMode
    ? {
        LOW: 'text-emerald-800 border-emerald-300 bg-emerald-50',
        MEDIUM: 'text-amber-900 border-amber-300 bg-amber-50',
        HIGH: 'text-rose-800 border-rose-300 bg-rose-50',
        CRITICAL: 'text-red-900 border-red-300 bg-red-50',
      }[level] || 'text-slate-700 border-slate-300 bg-slate-50'
    : {
        LOW: 'text-emerald-300 border-emerald-800 bg-emerald-950/30',
        MEDIUM: 'text-amber-300 border-amber-800 bg-amber-950/30',
        HIGH: 'text-red-300 border-red-800 bg-red-950/30',
        CRITICAL: 'text-red-200 border-red-700 bg-red-950/50',
      }[level] || 'text-slate-300 border-slate-700 bg-slate-950'

  return (
    <div
      className={`rounded-2xl border p-5 ${lightMode ? 'border-slate-300 bg-white' : 'border-slate-800 bg-slate-950/80'} ${compact ? '' : 'h-full'}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className={`text-[10px] font-bold uppercase tracking-[0.2em] ${lightMode ? 'text-slate-600' : 'text-slate-500'}`}>
            Session risk posture
          </p>
          <p className={`mt-2 text-5xl font-black tracking-tight ${lightMode ? 'text-slate-950' : 'text-white'}`}>
            {safeScore}
          </p>
          <p className={`mt-1 text-xs ${lightMode ? 'text-slate-600' : 'text-slate-500'}`}>out of 100</p>
        </div>
        <span
          className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-wide ${levelClass}`}
        >
          {level}
        </span>
      </div>

      <div className="mt-5 h-3 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all duration-700"
          style={{ width: safeScore + '%' }}
        />
      </div>

      <div className={`mt-4 rounded-xl border p-3 ${lightMode ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-900/70'}`}>
        <p className={`text-[10px] uppercase tracking-wide ${lightMode ? 'text-slate-600' : 'text-slate-600'}`}>
          Response mode
        </p>
        <p className={`mt-1 text-sm font-bold ${lightMode ? 'text-slate-900' : 'text-white'}`}>{mode}</p>
      </div>
    </div>
  )
}

export function RiskTrend({ timeline }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])
  const points = timeline || []
  return (
    <div className="h-72 w-full">
      <Line
        data={{
          labels: points.map((item) =>
            new Date(item.created_at).toLocaleTimeString()
          ),
          datasets: [
            {
              label: 'Risk score',
              data: points.map((item) => item.risk_score),
              fill: true,
              tension: 0.32,
              borderWidth: 2,
              pointRadius: 3,
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
          },
          scales: {
            y: {
              min: 0,
              max: 100,
              ticks: { color: lightMode ? '#334155' : '#64748b' },
              grid: { color: lightMode ? 'rgba(71,85,105,0.18)' : 'rgba(100,116,139,0.12)' },
            },
            x: {
              ticks: { color: lightMode ? '#334155' : '#64748b', maxTicksLimit: 8 },
              grid: { display: false },
            },
          },
        }}
      />
    </div>
  )
}

export function EventsChart({ eventStats }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])
  const stats = eventStats || []
  return (
    <div className="h-72 w-full">
      <Bar
        data={{
          labels: stats.map((item) => item.type),
          datasets: [
            {
              data: stats.map((item) => item.count),
              borderRadius: 8,
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              beginAtZero: true,
              ticks: { color: lightMode ? '#334155' : '#64748b' },
              grid: { color: lightMode ? 'rgba(71,85,105,0.18)' : 'rgba(100,116,139,0.12)' },
            },
            x: {
              ticks: { color: lightMode ? '#334155' : '#64748b', maxTicksLimit: 6 },
              grid: { display: false },
            },
          },
        }}
      />
    </div>
  )
}

export function AlertRow({ alert, actionLabel, onAction }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  const severityClass = lightMode
    ? {
        LOW: 'border-slate-300 text-slate-700 bg-slate-50',
        MEDIUM: 'border-amber-300 text-amber-900 bg-amber-50',
        HIGH: 'border-rose-300 text-rose-800 bg-rose-50',
        CRITICAL: 'border-red-300 bg-red-50 text-red-900',
      }[alert.severity] || 'border-slate-300 text-slate-700 bg-slate-50'
    : {
        LOW: 'border-slate-700 text-slate-400',
        MEDIUM: 'border-amber-800 text-amber-300',
        HIGH: 'border-red-800 text-red-300',
        CRITICAL: 'border-red-700 bg-red-950/20 text-red-200',
      }[alert.severity] || 'border-slate-700 text-slate-400'

  return (
    <article className={`rounded-2xl border p-4 ${lightMode ? 'border-slate-300 bg-white' : 'border-slate-800 bg-slate-950/70'}`}>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${severityClass}`}
            >
              {alert.severity}
            </span>
            <span className="text-[10px] uppercase tracking-wide text-slate-600">
              {alert.status}
            </span>
          </div>
          <h3 className={`mt-2 truncate text-sm font-bold ${lightMode ? 'text-slate-900' : 'text-white'}`}>
            {alert.title}
          </h3>
          <p className={`mt-1 text-sm leading-6 ${lightMode ? 'text-slate-700' : 'text-slate-400'}`}>
            {alert.message}
          </p>
          {alert.username && (
            <p className="mt-2 text-xs text-slate-600">
              Session owner:{' '}
              <span className="text-slate-400">{alert.username}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2 md:items-end">
          <time className="text-[10px] text-slate-600">
            {new Date(alert.created_at).toLocaleString()}
          </time>
          {onAction && actionLabel && alert.status === 'OPEN' && (
            <button
              type="button"
              onClick={onAction}
              className="rounded-lg border border-cyan-800 bg-cyan-950/20 px-3 py-2 text-xs font-bold text-cyan-300 transition hover:bg-cyan-950/40"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export function EmptyState({ title, text }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  return (
    <div className={`rounded-2xl border border-dashed p-8 text-center ${lightMode ? 'border-slate-300 bg-slate-50' : 'border-slate-800 bg-slate-950/40'}`}>
      <p className={`text-sm font-bold ${lightMode ? 'text-slate-800' : 'text-slate-300'}`}>{title}</p>
      <p className={`mx-auto mt-2 max-w-lg text-xs leading-5 ${lightMode ? 'text-slate-600' : 'text-slate-600'}`}>
        {text}
      </p>
    </div>
  )
}

export function QuickAction({ icon, title, text, onClick, tone = 'cyan' }) {
  const [lightMode, setLightMode] = useState(() =>
    (document.querySelector('[data-admin-theme]')?.getAttribute('data-admin-theme') === 'light')
  )
  useEffect(() => {
    const root = document.querySelector('[data-admin-theme]')
    if (!root) return
    const updateTheme = () => setLightMode(root.getAttribute('data-admin-theme') === 'light')
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(root, { attributes: true, attributeFilter: ['data-admin-theme'] })
    return () => observer.disconnect()
  }, [])

  const toneClass =
    {
      cyan: lightMode ? 'hover:border-cyan-300 hover:bg-cyan-50' : 'hover:border-cyan-800 hover:bg-cyan-950/20',
      purple: lightMode ? 'hover:border-purple-300 hover:bg-purple-50' : 'hover:border-purple-800 hover:bg-purple-950/20',
      amber: lightMode ? 'hover:border-amber-300 hover:bg-amber-50' : 'hover:border-amber-800 hover:bg-amber-950/20',
      red: lightMode ? 'hover:border-red-300 hover:bg-red-50' : 'hover:border-red-800 hover:bg-red-950/20',
    }[tone] || 'hover:border-cyan-800'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-2xl border p-4 text-left transition ${lightMode ? 'border-slate-300 bg-white' : 'border-slate-800 bg-slate-950/60'} ${toneClass}`}
    >
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-lg ${lightMode ? 'border-slate-300 bg-slate-100 text-slate-800' : 'border-slate-800 bg-slate-900'}`}>
          {icon}
        </span>
        <span>
          <span className={`block text-sm font-bold ${lightMode ? 'text-slate-900' : 'text-white'}`}>{title}</span>
          <span className={`mt-1 block text-xs leading-5 ${lightMode ? 'text-slate-600' : 'text-slate-500'}`}>
            {text}
          </span>
        </span>
      </div>
    </button>
  )
}
