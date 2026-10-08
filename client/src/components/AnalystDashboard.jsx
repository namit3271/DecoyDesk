import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import {
  AlertRow,
  EmptyState,
  EventsChart,
  MetricCard,
  QuickAction,
  RiskScoreCard,
  RiskTrend,
  SectionCard,
} from './DashboardPrimitives'
import { formatSessionId } from './dashboardUtils'

function AnalystDashboard({
  data,
  sessionId,
  onRefresh,
  onNavigate,
  onSelectSession,
}) {
  const [sessions, setSessions] = useState([])
  const [alerts, setAlerts] = useState([])
  const [message, setMessage] = useState('')

  const loadOpsData = useCallback(async () => {
    try {
      const [sessionsResponse, alertsResponse] = await Promise.all([
        api.get('/api/analyst/sessions'),
        api.get('/api/analyst/alerts?status=OPEN&limit=10'),
      ])
      setSessions(sessionsResponse.data.sessions)
      setAlerts(alertsResponse.data.alerts)
      setMessage('')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load SOC data')
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadOpsData()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadOpsData])

  const acknowledgeAlert = async (alertId) => {
    try {
      await api.post('/api/analyst/alerts/' + alertId + '/acknowledge')
      await loadOpsData()
      await onRefresh()
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to acknowledge alert')
    }
  }

  const highRiskSessions = sessions.filter((session) =>
    ['HIGH', 'CRITICAL'].includes(session.risk_level)
  )

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-emerald-900/40 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.14),transparent_32%),linear-gradient(135deg,#091a18,#07111d)] p-7 shadow-2xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-emerald-300">
              Security Operations Center
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Detect. Triage. Investigate.
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Monitor active sessions, prioritise risk, acknowledge alerts and
              jump directly into a session's evidence timeline.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                loadOpsData()
                onRefresh()
              }}
              className="rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-2.5 text-sm font-bold text-slate-200 hover:bg-slate-800"
            >
              Refresh SOC
            </button>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400"
            >
              Security center
            </button>
          </div>
        </div>
      </section>

      {message && (
        <div className="rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm text-red-300">
          {message}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard
          label="Active sessions"
          value={
            data.global?.activeSessions ??
            sessions.filter((item) => item.status === 'ACTIVE').length
          }
          detail="Currently monitored"
          icon="◉"
        />
        <MetricCard
          label="High risk"
          value={data.global?.highRiskSessions ?? highRiskSessions.length}
          detail="HIGH + CRITICAL"
          tone={highRiskSessions.length ? 'red' : 'green'}
          icon="!"
        />
        <MetricCard
          label="Open alerts"
          value={data.global?.openAlerts ?? alerts.length}
          detail="Needs triage"
          tone={alerts.length ? 'amber' : 'green'}
          icon="△"
        />
        <MetricCard
          label="Detections / 24h"
          value={data.global?.detections24h ?? 0}
          detail="Security findings"
          icon="◈"
        />
        <MetricCard
          label="Deception sessions"
          value={data.global?.deceptionSessions ?? 0}
          detail="Active controlled traps"
          tone="purple"
          icon="◇"
        />
        <MetricCard
          label="Decoy interactions"
          value={data.global?.decoyInteractions24h ?? 0}
          detail="Last 24 hours"
          tone={data.global?.decoyInteractions24h ? 'purple' : 'cyan'}
          icon="◆"
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.05fr_1.95fr]">
        <RiskScoreCard
          score={data.session.risk_score}
          level={data.session.risk_level}
          mode={data.session.mode}
        />
        <SectionCard
          eyebrow="Current investigation context"
          title="Your analyst session"
          description="The dashboard retains your own analyst session while system-wide telemetry is shown below."
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Context label="Session" value={formatSessionId(sessionId)} />
            <Context label="Role" value="ANALYST" />
            <Context label="Mode" value={data.session.mode} />
          </div>
          <div className="mt-5">
            <RiskTrend timeline={data.riskTimeline || []} />
          </div>
        </SectionCard>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          eyebrow="Live telemetry"
          title="Event distribution"
          description="Current analyst-session event classes captured by the event collector."
        >
          <EventsChart eventStats={data.eventStats || []} />
        </SectionCard>

        <SectionCard
          eyebrow="Priority queue"
          title="Open security alerts"
          description="Acknowledge an alert after reviewing its evidence and severity."
          actions={
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
            >
              Full investigation
            </button>
          }
        >
          {alerts.length ? (
            <div className="space-y-3">
              {alerts.slice(0, 4).map((alert) => (
                <AlertRow
                  key={alert.id}
                  alert={alert}
                  actionLabel="Acknowledge"
                  onAction={() => acknowledgeAlert(alert.id)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="Queue is clear"
              text="No open system alerts are waiting for analyst triage."
            />
          )}
        </SectionCard>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          eyebrow="Risk distribution"
          title="Active session risk"
          description="A quick SOC view of current LOW, MEDIUM, HIGH and CRITICAL sessions."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(data.global?.riskDistribution || []).length ? (
              data.global.riskDistribution.map((item) => (
                <div
                  key={item.level}
                  className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">
                      {item.level}
                    </span>
                    <span className="text-2xl font-black text-slate-200">
                      {item.count}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                title="No active sessions"
                text="Session risk distribution will populate as accounts sign in."
              />
            )}
          </div>
        </SectionCard>
        <SectionCard
          eyebrow="Detection frequency"
          title="Top findings"
          description="Most frequent detections observed during the last 24 hours."
        >
          {(data.global?.detectionFrequency || []).length ? (
            <div className="space-y-3">
              {data.global.detectionFrequency.map((item) => (
                <div
                  key={item.rule}
                  className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <span className="truncate text-sm font-bold text-white">
                    {item.rule}
                  </span>
                  <span className="rounded-full border border-emerald-800 px-2.5 py-1 text-[10px] font-black text-emerald-300">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No findings"
              text="No detection rule has fired during the last 24 hours."
            />
          )}
        </SectionCard>
      </section>

      <SectionCard
        eyebrow="Session monitoring"
        title="Highest-risk sessions"
        description="Select a session to make it the investigation target for Replay, Security Center and MITRE Mapping."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('sessions')}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
          >
            Open session monitor
          </button>
        }
      >
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-950 text-[10px] uppercase tracking-[0.18em] text-slate-600">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {(data.global?.topRiskSessions || sessions)
                .slice(0, 8)
                .map((session) => (
                  <tr
                    key={session.id}
                    className="border-t border-slate-800 bg-slate-900/40"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-200">
                      {session.username || 'User #' + session.user_id}
                      <span className="ml-2 text-[10px] text-slate-600">
                        {formatSessionId(session.id)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {session.role}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-black ${
                          ['HIGH', 'CRITICAL'].includes(session.risk_level)
                            ? 'text-red-300'
                            : session.risk_level === 'MEDIUM'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {session.risk_score} · {session.risk_level}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {session.mode}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id)
                          onNavigate('replay')
                        }}
                        className="rounded-lg border border-emerald-800 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-950/30"
                      >
                        Investigate
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <section className="grid gap-3 md:grid-cols-3">
        <QuickAction
          icon="▶"
          title="Replay a session"
          text="Step through activity, detection, risk and policy changes."
          onClick={() => onNavigate('replay')}
          tone="purple"
        />
        <QuickAction
          icon="◎"
          title="Map behaviours"
          text="Review educational MITRE ATT&CK technique mappings."
          onClick={() => onNavigate('mitre')}
          tone="cyan"
        />
        <QuickAction
          icon="▤"
          title="Review all sessions"
          text="Compare users, roles, risk scores and response modes."
          onClick={() => onNavigate('sessions')}
          tone="amber"
        />
      </section>
    </div>
  )
}

function Context({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <p className="text-[10px] uppercase tracking-wide text-slate-600">
        {label}
      </p>
      <p className="mt-2 text-sm font-bold text-white">{value}</p>
    </div>
  )
}

export default AnalystDashboard
