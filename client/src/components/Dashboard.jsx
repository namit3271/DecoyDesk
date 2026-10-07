import { useMemo } from 'react'
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  BarElement,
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

function Dashboard({ data, onRefresh, onLogout }) {
  const riskData = useMemo(() => ({
    labels: data.riskTimeline.map((item) =>
      new Date(item.created_at).toLocaleTimeString()
    ),
    datasets: [
      {
        label: 'Risk Score',
        data: data.riskTimeline.map((item) => item.risk_score),
        fill: true,
        tension: 0.25,
      },
    ],
  }), [data.riskTimeline])

  const eventData = useMemo(() => ({
    labels: data.eventStats.map((item) => item.type),
    datasets: [
      {
        label: 'Events',
        data: data.eventStats.map((item) => item.count),
      },
    ],
  }), [data.eventStats])

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-cyan-400">
              Security dashboard
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              Session monitoring
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Real-time view of activity, risk, detections and alerts.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Metric label="Role" value={data.session.role} />
          <Metric
            label="Risk"
            value={`${data.session.risk_level} (${data.session.risk_score})`}
          />
          <Metric label="Mode" value={data.session.mode} />
          <Metric label="Events" value={data.summary.eventCount} />
          <Metric label="Open alerts" value={data.summary.openAlertCount} />
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <ChartCard title="Risk timeline">
          <Line
            data={riskData}
            options={{
              responsive: true,
              plugins: {
                legend: { display: false },
              },
              scales: {
                y: { min: 0, max: 100 },
              },
            }}
          />
        </ChartCard>

        <ChartCard title="Event distribution">
          <Bar
            data={eventData}
            options={{
              responsive: true,
              plugins: {
                legend: { display: false },
              },
            }}
          />
        </ChartCard>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <DataCard
          title="Recent detections"
          emptyMessage="No detections in this session."
        >
          {data.recentDetections.map((detection) => (
            <div
              key={detection.id}
              className="rounded-lg border border-slate-800 bg-slate-950 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-white">
                    {detection.rule_name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(detection.created_at).toLocaleString()}
                  </p>
                </div>
                <span className="text-sm text-amber-300">
                  +{detection.risk_impact}
                </span>
              </div>
            </div>
          ))}
        </DataCard>

        <DataCard
          title="Recent alerts"
          emptyMessage="No alerts in this session."
        >
          {data.recentAlerts.map((alert) => (
            <div
              key={alert.id}
              className="rounded-lg border border-slate-800 bg-slate-950 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-white">{alert.title}</p>
                  <p className="mt-1 text-sm text-slate-400">
                    {alert.message}
                  </p>
                </div>
                <span className="text-xs uppercase text-red-300">
                  {alert.severity}
                </span>
              </div>
            </div>
          ))}
        </DataCard>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">Recent activity</h3>
            <p className="mt-1 text-sm text-slate-500">
              Security events captured for the active session.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            {data.recentEvents.length} shown
          </span>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">Time</th>
                <th className="px-3 py-3">Event</th>
                <th className="px-3 py-3">Action</th>
                <th className="px-3 py-3">Source</th>
              </tr>
            </thead>
            <tbody>
              {data.recentEvents.map((event) => (
                <tr key={event.id} className="border-b border-slate-900">
                  <td className="px-3 py-3 text-slate-500">
                    {new Date(event.created_at).toLocaleTimeString()}
                  </td>
                  <td className="px-3 py-3 text-slate-200">
                    {event.event_type}
                  </td>
                  <td className="px-3 py-3 text-slate-400">
                    {event.action}
                  </td>
                  <td className="px-3 py-3 text-slate-500">
                    {event.source}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function Metric({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 truncate font-semibold text-cyan-200">{value}</p>
    </div>
  )
}

function ChartCard({ title, children }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <h3 className="mb-5 text-lg font-semibold">{title}</h3>
      {children}
    </div>
  )
}

function DataCard({ title, children, emptyMessage }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-5 space-y-3">
        {children || (
          <p className="text-sm text-slate-500">{emptyMessage}</p>
        )}
      </div>
    </div>
  )
}

export default Dashboard
