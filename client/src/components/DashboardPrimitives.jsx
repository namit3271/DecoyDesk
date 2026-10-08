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

  return (
    <article
      className={`rounded-2xl border p-5 shadow-lg ${toneClasses[tone] || toneClasses.slate}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            {label}
          </p>
          <p className="mt-3 text-3xl font-black tracking-tight">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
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
  eyebrow,
  title,
  description,
  actions,
  children,
  className = '',
}) {
  return (
    <section
      className={`rounded-3xl border border-slate-800/90 bg-slate-900/75 p-6 shadow-xl backdrop-blur ${className}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          {eyebrow && (
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-400">
              {eyebrow}
            </p>
          )}
          <h2 className="mt-2 text-xl font-black tracking-tight text-white">
            {title}
          </h2>
          {description && (
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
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
  const safeScore = Math.max(0, Math.min(Number(score) || 0, 100))
  const levelClass =
    {
      LOW: 'text-emerald-300 border-emerald-800 bg-emerald-950/30',
      MEDIUM: 'text-amber-300 border-amber-800 bg-amber-950/30',
      HIGH: 'text-red-300 border-red-800 bg-red-950/30',
      CRITICAL: 'text-red-200 border-red-700 bg-red-950/50',
    }[level] || 'text-slate-300 border-slate-700 bg-slate-950'

  return (
    <div
      className={`rounded-2xl border border-slate-800 bg-slate-950/80 p-5 ${compact ? '' : 'h-full'}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            Session risk posture
          </p>
          <p className="mt-2 text-5xl font-black tracking-tight text-white">
            {safeScore}
          </p>
          <p className="mt-1 text-xs text-slate-500">out of 100</p>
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

      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <p className="text-[10px] uppercase tracking-wide text-slate-600">
          Response mode
        </p>
        <p className="mt-1 text-sm font-bold text-white">{mode}</p>
      </div>
    </div>
  )
}

export function RiskTrend({ timeline }) {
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
              ticks: { color: '#64748b' },
              grid: { color: 'rgba(100,116,139,0.12)' },
            },
            x: {
              ticks: { color: '#64748b', maxTicksLimit: 8 },
              grid: { display: false },
            },
          },
        }}
      />
    </div>
  )
}

export function EventsChart({ eventStats }) {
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
              ticks: { color: '#64748b' },
              grid: { color: 'rgba(100,116,139,0.12)' },
            },
            x: {
              ticks: { color: '#64748b', maxTicksLimit: 6 },
              grid: { display: false },
            },
          },
        }}
      />
    </div>
  )
}

export function AlertRow({ alert, actionLabel, onAction }) {
  const severityClass =
    {
      LOW: 'border-slate-700 text-slate-400',
      MEDIUM: 'border-amber-800 text-amber-300',
      HIGH: 'border-red-800 text-red-300',
      CRITICAL: 'border-red-700 bg-red-950/20 text-red-200',
    }[alert.severity] || 'border-slate-700 text-slate-400'

  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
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
          <h3 className="mt-2 truncate text-sm font-bold text-white">
            {alert.title}
          </h3>
          <p className="mt-1 text-sm leading-6 text-slate-400">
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
  return (
    <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-center">
      <p className="text-sm font-bold text-slate-300">{title}</p>
      <p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-slate-600">
        {text}
      </p>
    </div>
  )
}

export function QuickAction({ icon, title, text, onClick, tone = 'cyan' }) {
  const toneClass =
    {
      cyan: 'hover:border-cyan-800 hover:bg-cyan-950/20',
      purple: 'hover:border-purple-800 hover:bg-purple-950/20',
      amber: 'hover:border-amber-800 hover:bg-amber-950/20',
      red: 'hover:border-red-800 hover:bg-red-950/20',
    }[tone] || 'hover:border-cyan-800'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-left transition ${toneClass}`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-lg">
          {icon}
        </span>
        <span>
          <span className="block text-sm font-bold text-white">{title}</span>
          <span className="mt-1 block text-xs leading-5 text-slate-500">
            {text}
          </span>
        </span>
      </div>
    </button>
  )
}
