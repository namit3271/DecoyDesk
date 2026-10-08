import {
  EmptyState,
  MetricCard,
  QuickAction,
  RiskScoreCard,
  RiskTrend,
  SectionCard,
} from './DashboardPrimitives'
import { riskTone } from './dashboardUtils'

function UserDashboard({ data, workspace, onRefresh, onNavigate }) {
  const session = data.session
  const recentEvents = data.recentEvents || []
  const recentAlerts = data.recentAlerts || []
  const files = workspace?.assets || []

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-cyan-900/40 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.16),transparent_34%),linear-gradient(135deg,#0b1224,#080d1b)] p-7 shadow-2xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300">
              Personal Security Workspace
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Your session, your risk context.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
              DecoyDesk records your workspace activity and continuously
              evaluates the current session. Your role never changes because
              risk changes.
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
              onClick={() => onNavigate('workspace')}
              className="rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-cyan-400"
            >
              Open workspace
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Risk score"
          value={session.risk_score}
          detail={session.risk_level + ' current posture'}
          tone={riskTone(session.risk_level)}
          icon="◉"
        />
        <MetricCard
          label="Workspace"
          value={session.mode}
          detail={workspace?.banner || 'Current response mode'}
          tone={session.mode === 'DECEPTION' ? 'red' : 'cyan'}
          icon="▦"
        />
        <MetricCard
          label="My events"
          value={data.summary.eventCount}
          detail="Captured in this session"
          icon="⌁"
        />
        <MetricCard
          label="Open alerts"
          value={data.summary.openAlertCount}
          detail={
            data.summary.openAlertCount
              ? 'Review security attention'
              : 'No open alert'
          }
          tone={data.summary.openAlertCount ? 'red' : 'green'}
          icon="!"
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.1fr_1.9fr]">
        <RiskScoreCard
          score={session.risk_score}
          level={session.risk_level}
          mode={session.mode}
        />
        <SectionCard
          eyebrow="Risk timeline"
          title="How the session changed"
          description="This chart shows your session risk as new evidence was processed."
        >
          {data.riskTimeline?.length ? (
            <RiskTrend timeline={data.riskTimeline} />
          ) : (
            <EmptyState
              title="No risk changes yet"
              text="Risk history will appear as the session generates meaningful evidence."
            />
          )}
        </SectionCard>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <SectionCard
          eyebrow="Quick actions"
          title="Workspace controls"
          description="Explore the synthetic environment without touching real operating-system files."
        >
          <div className="space-y-3">
            <QuickAction
              icon="▦"
              title="Open My Workspace"
              text={files.length + ' synthetic resources are available.'}
              onClick={() => onNavigate('workspace')}
            />
            <QuickAction
              icon="◌"
              title="Review my activity"
              text="See the latest events captured from your session."
              onClick={() =>
                window.scrollTo({
                  top: document.body.scrollHeight,
                  behavior: 'smooth',
                })
              }
            />
          </div>
        </SectionCard>

        <SectionCard
          eyebrow="Current mode"
          title={
            session.mode === 'DECEPTION'
              ? 'Controlled deception is active'
              : session.mode === 'MONITORED'
                ? 'Enhanced monitoring is active'
                : 'Normal mode is active'
          }
          description={
            session.mode === 'DECEPTION'
              ? 'The policy engine moved this session to synthetic decoy resources after elevated risk evidence.'
              : session.mode === 'MONITORED'
                ? 'The session remains operational while receiving enhanced monitoring.'
                : 'The session is operating in the standard synthetic workspace.'
          }
        >
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-slate-600">
              Safety boundary
            </p>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              {workspace?.safety ||
                'Workspace content is synthetic and controlled.'}
            </p>
          </div>
        </SectionCard>

        <SectionCard
          eyebrow="Security attention"
          title="Recent alerts"
          description="Alerts produced from this session's detection evidence."
        >
          {recentAlerts.length ? (
            <div className="space-y-3">
              {recentAlerts.slice(0, 3).map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-red-300">
                      {alert.severity}
                    </span>
                    <span className="text-[10px] text-slate-600">
                      {alert.status}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-bold text-white">
                    {alert.title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {alert.message}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No alerts"
              text="Your session currently has no generated security alerts."
            />
          )}
        </SectionCard>
      </section>

      <SectionCard
        eyebrow="Activity stream"
        title="My recent activity"
        description="User actions remain visible to the security pipeline without exposing real system data."
      >
        {recentEvents.length ? (
          <div className="space-y-2">
            {recentEvents.map((event) => (
              <div
                key={event.id}
                className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:grid-cols-[150px_160px_1fr]"
              >
                <span className="text-xs text-slate-600">
                  {new Date(event.created_at).toLocaleTimeString()}
                </span>
                <span className="text-xs font-bold text-cyan-300">
                  {event.event_type}
                </span>
                <span className="text-sm text-slate-300">{event.action}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No activity captured yet"
            text="Open a synthetic resource to begin the session activity story."
          />
        )}
      </SectionCard>
    </div>
  )
}

export default UserDashboard
