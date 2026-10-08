import {
  AlertRow,
  EmptyState,
  MetricCard,
  QuickAction,
  SectionCard,
  RiskScoreCard,
  RiskTrend,
} from './DashboardPrimitives'
import { formatSessionId } from './dashboardUtils'

function AdminDashboard({ data, sessionId, onRefresh, onNavigate }) {
  const admin = data.admin || {}
  const global = data.global || {}
  const session = data.session

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-orange-900/40 bg-[radial-gradient(circle_at_top_right,rgba(249,115,22,0.16),transparent_32%),linear-gradient(135deg,#1a1009,#0a101b)] p-7 shadow-2xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-orange-300">
              Security Administration
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Command. Govern. Protect.
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Manage identities, detection rules, policies and auditability
              while keeping the live security posture visible.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-2.5 text-sm font-bold text-slate-200 hover:bg-slate-800"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-orange-400"
            >
              Open admin controls
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Total users"
          value={admin.totalUsers ?? 0}
          detail="Platform identities"
          icon="◉"
        />
        <MetricCard
          label="Active users"
          value={admin.activeUsers ?? 0}
          detail="Enabled accounts"
          tone="green"
          icon="✓"
        />
        <MetricCard
          label="Enabled rules"
          value={admin.enabledRules ?? 0}
          detail="Detection controls"
          tone="cyan"
          icon="◈"
        />
        <MetricCard
          label="Open alerts"
          value={global.openAlerts ?? 0}
          detail="System-wide"
          tone={global.openAlerts ? 'amber' : 'green'}
          icon="!"
        />
        <MetricCard
          label="Deception sessions"
          value={global.deceptionSessions ?? 0}
          detail="Active controlled traps"
          tone="purple"
          icon="◇"
        />
        <MetricCard
          label="High-risk sessions"
          value={global.highRiskSessions ?? 0}
          detail="HIGH + CRITICAL"
          tone={global.highRiskSessions ? 'red' : 'green'}
          icon="▲"
        />
        <MetricCard
          label="Detections / 24h"
          value={global.detections24h ?? 0}
          detail="Security findings"
          tone={global.detections24h ? 'amber' : 'green'}
          icon="◈"
        />
        <MetricCard
          label="Denied access / 24h"
          value={admin.deniedAccess24h ?? 0}
          detail="RBAC security events"
          tone={admin.deniedAccess24h ? 'red' : 'green'}
          icon="⛉"
        />
        <MetricCard
          label="Decoy interactions"
          value={global.decoyInteractions24h ?? 0}
          detail="Last 24 hours"
          tone={global.decoyInteractions24h ? 'purple' : 'cyan'}
          icon="◇"
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1fr_1.8fr]">
        <RiskScoreCard
          score={session.risk_score}
          level={session.risk_level}
          mode={session.mode}
        />
        <SectionCard
          eyebrow="Platform posture"
          title="Administration health"
          description="Governance controls remain separate from the risk state of the current administrator session."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Posture label="RBAC enforcement" value="Active" />
            <Posture label="Synthetic workspace" value="Enabled" />
            <Posture label="Audit logging" value="Winston + SQLite" />
            <Posture label="Policy engine" value="Enabled" />
          </div>
          <div className="mt-5 rounded-2xl border border-orange-900/40 bg-orange-950/10 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-orange-300">
              Current administrator session
            </p>
            <p className="mt-2 text-sm text-slate-300">
              {formatSessionId(sessionId)} · {session.risk_level} ·{' '}
              {session.mode}
            </p>
          </div>
        </SectionCard>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard
          eyebrow="Security telemetry"
          title="Risk movement"
          description="Current session trend, retained for operational context while system metrics remain global."
        >
          <RiskTrend timeline={data.riskTimeline || []} />
        </SectionCard>
        <SectionCard
          eyebrow="System alerts"
          title="Most recent security attention"
          description="High-value alerts across monitored sessions."
        >
          {(global.recentSystemAlerts || []).length ? (
            <div className="space-y-3">
              {global.recentSystemAlerts.slice(0, 4).map((alert) => (
                <AlertRow key={alert.id} alert={alert} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recent system alerts"
              text="The alert stream is currently quiet."
            />
          )}
        </SectionCard>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          eyebrow="Risk distribution"
          title="Active session posture"
          description="How active sessions are distributed across LOW, MEDIUM, HIGH and CRITICAL risk."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(global.riskDistribution || []).length ? (
              global.riskDistribution.map((item) => (
                <div
                  key={item.level}
                  className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-white">
                      {item.level}
                    </span>
                    <span className="text-2xl font-black text-slate-200">
                      {item.count}
                    </span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-cyan-400"
                      style={{
                        width: Math.min(Number(item.count) * 20, 100) + '%',
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                title="No active sessions"
                text="Live risk distribution will appear as users authenticate."
              />
            )}
          </div>
        </SectionCard>

        <SectionCard
          eyebrow="Detection frequency"
          title="Most frequent findings"
          description="Rule matches observed during the previous 24 hours."
        >
          {(global.detectionFrequency || []).length ? (
            <div className="space-y-3">
              {global.detectionFrequency.map((item) => (
                <div
                  key={item.rule}
                  className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-bold text-white">
                      {item.rule}
                    </span>
                    <span className="rounded-full border border-orange-800 px-2.5 py-1 text-[10px] font-black text-orange-300">
                      {item.count}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No detections yet"
              text="The detection engine has not produced any findings in the last 24 hours."
            />
          )}
        </SectionCard>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <QuickAction
          icon="⚙"
          title="Identity & access"
          text="Activate or deactivate accounts and change platform roles."
          onClick={() => onNavigate('admin')}
          tone="amber"
        />
        <QuickAction
          icon="◈"
          title="Detection engineering"
          text="Enable or disable rules and review their risk impact."
          onClick={() => onNavigate('admin')}
          tone="cyan"
        />
        <QuickAction
          icon="▤"
          title="Audit trail"
          text="Review governance changes and denied access events."
          onClick={() => onNavigate('admin')}
          tone="red"
        />
      </section>
    </div>
  )
}

function Posture({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-slate-600">
        {label}
      </p>
      <p className="mt-2 text-sm font-bold text-white">{value}</p>
    </div>
  )
}

export default AdminDashboard
