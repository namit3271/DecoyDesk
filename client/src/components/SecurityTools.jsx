import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { AlertRow, EmptyState, SectionCard } from './DashboardPrimitives'
import { formatSessionId } from './dashboardUtils'

function SecurityTools({
  role,
  sessionId,
  ownSessionId,
  onRefresh,
  onNavigate,
}) {
  const [investigation, setInvestigation] = useState(null)
  const [alerts, setAlerts] = useState([])
  const [search, setSearch] = useState('')
  const [eventType, setEventType] = useState('')
  const [severity, setSeverity] = useState('')
  const [runningScenario, setRunningScenario] = useState('')
  const [demoStep, setDemoStep] = useState(0)
  const [message, setMessage] = useState('')
  const targetIsOwnSession = sessionId === ownSessionId

  const loadInvestigation = useCallback(async () => {
    const params = new URLSearchParams()

    if (search.trim()) params.set('search', search.trim())
    if (eventType) params.set('eventType', eventType)
    if (severity) params.set('severity', severity)
    if (role !== 'USER' && sessionId) params.set('sessionId', sessionId)

    try {
      const response = await api.get(
        '/api/investigation' + (params.toString() ? '?' + params : '')
      )
      setInvestigation(response.data)
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to load investigation data'
      )
    }
  }, [eventType, role, search, sessionId, severity])

  const loadAlerts = useCallback(async () => {
    if (role === 'USER') {
      setAlerts([])
      return
    }

    try {
      const response = await api.get('/api/analyst/alerts?status=OPEN&limit=12')
      setAlerts(response.data.alerts)
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load alert queue')
    }
  }, [role])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadInvestigation()
    }, 120)

    return () => window.clearTimeout(timer)
  }, [loadInvestigation])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadAlerts()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadAlerts])

  const acknowledgeAlert = async (alertId) => {
    try {
      await api.post('/api/analyst/alerts/' + alertId + '/acknowledge')
      await Promise.all([loadAlerts(), loadInvestigation(), onRefresh()])
      setMessage('Alert acknowledged and audit trail updated.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to acknowledge alert')
    }
  }

  const runScenario = async (scenario) => {
    if (!targetIsOwnSession) {
      setMessage('Select your own session before running a simulation.')
      return
    }

    setRunningScenario(scenario)
    setMessage('')

    try {
      const response = await api.post('/api/simulator/run', { scenario })
      const detections = response.data.steps.flatMap(
        (step) => step.detections || []
      )

      setMessage(
        detections.length
          ? 'Scenario completed. Detection, risk and policy evidence were generated.'
          : 'Scenario completed and activity was recorded.'
      )

      await Promise.all([onRefresh(), loadInvestigation(), loadAlerts()])
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to run scenario')
    } finally {
      setRunningScenario('')
    }
  }

  const runFullAttackChain = async () => {
    if (!targetIsOwnSession) {
      setMessage(
        'Select your own session before running the full attack chain.'
      )
      return
    }

    setRunningScenario('FULL_ATTACK_CHAIN')
    setDemoStep(1)
    setMessage('Step 1/3: generating suspicious activity…')

    try {
      const burstResponse = await api.post('/api/simulator/run', {
        scenario: 'SUSPICIOUS_BURST',
      })

      const burstDetections = burstResponse.data.steps.flatMap(
        (step) => step.detections || []
      )

      if (!burstDetections.length) {
        throw new Error(
          'The suspicious-burst scenario did not produce a detection'
        )
      }

      await onRefresh()
      setDemoStep(2)
      setMessage(
        'Step 2/3: detection fired, risk increased and policy responded.'
      )

      await api.post('/api/simulator/run', {
        scenario: 'DECOY_INTERACTION',
      })

      await onRefresh()
      await Promise.all([loadInvestigation(), loadAlerts()])
      setDemoStep(3)
      setMessage(
        'Step 3/3: decoy interaction captured. Evidence is ready for replay.'
      )
    } catch (error) {
      setMessage(
        error.response?.data?.message ||
          error.message ||
          'Unable to run the full attack chain'
      )
    } finally {
      setRunningScenario('')
    }
  }

  const downloadReport = async (format) => {
    try {
      const query =
        role !== 'USER' && sessionId
          ? '?sessionId=' + encodeURIComponent(sessionId)
          : ''

      if (format === 'json') {
        const response = await api.get('/api/reports/incident' + query)
        downloadBlob(
          new Blob([JSON.stringify(response.data, null, 2)], {
            type: 'application/json',
          }),
          'decoydesk-incident-report.json'
        )
      } else {
        const response = await api.get('/api/reports/incident.csv' + query, {
          responseType: 'blob',
        })
        downloadBlob(response.data, 'decoydesk-incident-evidence.csv')
      }

      setMessage('Incident report exported successfully.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to export report')
    }
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-purple-900/40 bg-[radial-gradient(circle_at_top_right,rgba(168,85,247,0.16),transparent_32%),linear-gradient(135deg,#120b1b,#080d17)] p-7 shadow-2xl">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-purple-300">
              {role === 'ADMIN'
                ? 'Security operations'
                : 'Analyst investigation'}
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Evidence, triage and response.
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Review correlated evidence for the selected session, acknowledge
              alerts and reproduce the controlled detection-to-deception loop.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-[10px] font-black uppercase text-slate-400">
              Target {formatSessionId(sessionId)}
            </span>
            {!targetIsOwnSession && (
              <button
                type="button"
                onClick={() => onNavigate('sessions')}
                className="rounded-xl border border-purple-800 bg-purple-950/20 px-4 py-2.5 text-xs font-black text-purple-300 hover:bg-purple-950/40"
              >
                Change target
              </button>
            )}
          </div>
        </div>
      </section>

      {message && (
        <div className="rounded-xl border border-cyan-900/40 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-300">
          {message}
        </div>
      )}

      <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600">
            Safety
          </span>
          <span className="text-xs text-slate-500">
            All scenarios generate synthetic events only. No real credentials,
            malware, exploitation, or OS-level file changes are used.
          </span>
        </div>
      </div>

      {!targetIsOwnSession && (
        <div className="rounded-2xl border border-purple-900/50 bg-purple-950/10 p-5">
          <p className="text-sm font-bold text-purple-300">
            Investigation target mode
          </p>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Simulation buttons are disabled because this target belongs to
            another session. Reviewing another session must remain a
            read-and-triage action.
          </p>
        </div>
      )}

      {targetIsOwnSession && (
        <SectionCard
          eyebrow="Controlled simulation"
          title="Reproduce the complete defensive loop"
          description="Generate synthetic activity without touching real operating-system files."
        >
          <div className="flex flex-wrap gap-3">
            <ScenarioButton
              label="Normal employee"
              loading={runningScenario === 'NORMAL_ACTIVITY'}
              onClick={() => runScenario('NORMAL_ACTIVITY')}
            />
            <ScenarioButton
              label="Suspicious burst"
              loading={runningScenario === 'SUSPICIOUS_BURST'}
              onClick={() => runScenario('SUSPICIOUS_BURST')}
            />
            <ScenarioButton
              label="Credential abuse"
              loading={runningScenario === 'CREDENTIAL_ABUSE'}
              onClick={() => runScenario('CREDENTIAL_ABUSE')}
            />
            <ScenarioButton
              label="Privilege abuse"
              loading={runningScenario === 'PRIVILEGE_ABUSE'}
              onClick={() => runScenario('PRIVILEGE_ABUSE')}
            />
            <ScenarioButton
              label="Decoy interaction"
              loading={runningScenario === 'DECOY_INTERACTION'}
              onClick={() => runScenario('DECOY_INTERACTION')}
            />
            <ScenarioButton
              label="Run full attack chain"
              loading={runningScenario === 'FULL_ATTACK_CHAIN'}
              onClick={runFullAttackChain}
            />
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              ['1', 'Suspicious activity'],
              ['2', 'Risk + policy'],
              ['3', 'Decoy evidence'],
            ].map(([number, label], index) => (
              <div
                key={number}
                className={`rounded-2xl border p-4 ${
                  demoStep >= index + 1
                    ? 'border-purple-800 bg-purple-950/20'
                    : 'border-slate-800 bg-slate-950/50'
                }`}
              >
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600">
                  Step {number}
                </p>
                <p className="mt-2 text-sm font-bold text-white">{label}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {role !== 'USER' && (
        <SectionCard
          eyebrow="Alert triage"
          title="Open security alerts"
          description="Review high-value alerts across sessions and acknowledge them after triage."
        >
          {alerts.length ? (
            <div className="space-y-3">
              {alerts.slice(0, 6).map((alert) => (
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
              title="Alert queue is clear"
              text="No open alerts require analyst attention."
            />
          )}
        </SectionCard>
      )}

      <SectionCard
        eyebrow="Investigation"
        title="Evidence explorer"
        description="Search and filter the selected session without leaving the analyst workflow."
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadReport('json')}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
            >
              JSON
            </button>
            <button
              type="button"
              onClick={() => downloadReport('csv')}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
            >
              CSV
            </button>
          </div>
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search evidence..."
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-purple-700"
          />
          <select
            value={eventType}
            onChange={(event) => setEventType(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white"
          >
            <option value="">All event types</option>
            <option value="ASSET_VIEW">ASSET_VIEW</option>
            <option value="ASSET_DOWNLOAD">ASSET_DOWNLOAD</option>
            <option value="ASSET_SEARCH">ASSET_SEARCH</option>
            <option value="USER_ACTION">USER_ACTION</option>
          </select>
          <select
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white"
          >
            <option value="">All severities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-4">
          <Mini label="Events" value={investigation?.counts.events || 0} />
          <Mini
            label="Detections"
            value={investigation?.counts.detections || 0}
          />
          <Mini label="Alerts" value={investigation?.counts.alerts || 0} />
          <Mini label="Audit" value={investigation?.counts.auditLogs || 0} />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <EvidenceList title="Detections" empty="No matching detections.">
            {(investigation?.detections || []).map((detection) => (
              <div
                key={detection.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-white">
                      {detection.rule_name}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-600">
                      {new Date(detection.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded-full border border-amber-800 px-2 py-1 text-[10px] font-black text-amber-300">
                    +{detection.risk_impact}
                  </span>
                </div>
                <pre className="mt-3 max-h-48 overflow-auto rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-400">
                  {JSON.stringify(safeJson(detection.evidence_json), null, 2)}
                </pre>
              </div>
            ))}
          </EvidenceList>

          <EvidenceList title="Events" empty="No matching events.">
            {(investigation?.events || []).slice(0, 12).map((event) => (
              <div
                key={event.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-cyan-300">
                    {event.event_type}
                  </span>
                  <span className="text-[10px] text-slate-600">
                    {new Date(event.created_at).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-2 text-sm font-bold text-white">
                  {event.action}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {event.asset_id || 'Session event'} · {event.source}
                </p>
              </div>
            ))}
          </EvidenceList>
        </div>
      </SectionCard>
    </div>
  )
}

function ScenarioButton({ label, loading, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-black text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? 'Running…' : label}
    </button>
  )
}

function Mini({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-slate-600">
        {label}
      </p>
      <p className="mt-2 text-2xl font-black text-white">{value}</p>
    </div>
  )
}

function EvidenceList({ title, empty, children }) {
  return (
    <div>
      <h3 className="text-sm font-black uppercase tracking-[0.16em] text-slate-400">
        {title}
      </h3>
      <div className="mt-3 space-y-3">
        {children?.length ? (
          children
        ) : (
          <EmptyState
            title={empty}
            text="Change the filters or create new controlled activity."
          />
        )}
      </div>
    </div>
  )
}

function safeJson(value) {
  try {
    return JSON.parse(value || '{}')
  } catch {
    return {}
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export default SecurityTools
