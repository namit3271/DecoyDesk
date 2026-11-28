import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { EmptyState, SectionCard } from './DashboardPrimitives'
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
  const [simulationState, setSimulationState] = useState(null)
  const [simulationScorecardState, setSimulationScorecardState] = useState({
    sessionId: null,
    items: [],
  })
  const [startingSimulation, setStartingSimulation] = useState(false)
  const simulationSession =
    simulationState?.adminSessionId === sessionId
      ? simulationState.session
      : null
  const simulationScorecards =
    simulationScorecardState.sessionId === simulationSession?.id
      ? simulationScorecardState.items
      : []
  const investigationSessionId = simulationSession?.id || sessionId
  const targetIsOwnSession = sessionId === ownSessionId

  const loadInvestigation = useCallback(
    async (targetSessionId = investigationSessionId) => {
      const params = new URLSearchParams()

      if (search.trim()) params.set('search', search.trim())
      if (eventType) params.set('eventType', eventType)
      if (severity) params.set('severity', severity)
      if (role !== 'USER' && targetSessionId) {
        params.set('sessionId', targetSessionId)
      }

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
    },
    [eventType, investigationSessionId, role, search, severity]
  )

  const loadAlerts = useCallback(async () => {
    if (role === 'USER') {
      setAlerts([])
      return
    }

    try {
      const response = await api.get('/api/analyst/alerts?limit=50')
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

  useEffect(() => {
    if (role !== 'ADMIN' || !simulationSession?.id) return

    const targetSessionId = simulationSession.id
    let cancelled = false
    api
      .get('/api/simulator/scorecards/' + encodeURIComponent(targetSessionId))
      .then((response) => {
        if (!cancelled) {
          setSimulationScorecardState({
            sessionId: targetSessionId,
            items: response.data.scorecards || [],
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSimulationScorecardState({
            sessionId: targetSessionId,
            items: [],
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [role, simulationSession?.id])

  const reviewAlert = async (alertId, outcome, note) => {
    try {
      await api.post('/api/analyst/alerts/' + alertId + '/review', {
        outcome,
        note,
      })
      await Promise.all([loadAlerts(), loadInvestigation(), onRefresh()])
      setMessage('Review recorded in the audit trail.')
      return true
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to record alert review'
      )
      return false
    }
  }

  const startSimulationSession = async (forceNew = false) => {
    if (!forceNew && simulationSession?.status === 'ACTIVE') {
      return simulationSession
    }

    setStartingSimulation(true)
    try {
      const response = await api.post('/api/simulator/session')
      setSimulationState({
        adminSessionId: sessionId,
        session: response.data.session,
      })
      if (forceNew) {
        setDemoStep(0)
        setSimulationScorecardState({
          sessionId: response.data.session.id,
          items: [],
        })
      }
      setMessage('A separate synthetic USER session is ready for simulation.')
      return response.data.session
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to start a simulation session'
      )
      return null
    } finally {
      setStartingSimulation(false)
    }
  }

  const runScenario = async (scenario) => {
    setRunningScenario(scenario)
    setMessage('')

    try {
      const activeSession = await startSimulationSession()
      if (!activeSession) return

      const response = await api.post('/api/simulator/run', {
        scenario,
        sessionId: activeSession.id,
      })
      setSimulationScorecardState((current) => ({
        sessionId: activeSession.id,
        items: [
          response.data.scorecard,
          ...(current.sessionId === activeSession.id ? current.items : []),
        ]
          .filter(Boolean)
          .slice(0, 10),
      }))

      setMessage(
        'Simulation completed. Scenario outcome: ' +
          (response.data.scorecard?.score ?? 'not scored') +
          '/100. Review the scorecard and evidence below.'
      )

      await Promise.all([
        onRefresh(),
        loadInvestigation(activeSession.id),
        loadAlerts(),
      ])
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to run scenario')
    } finally {
      setRunningScenario('')
    }
  }

  const runFullAttackChain = async () => {
    setRunningScenario('FULL_ATTACK_CHAIN')
    setDemoStep(1)
    setMessage('Step 1/3: preparing the isolated simulation…')

    try {
      const activeSession = await startSimulationSession(true)
      if (!activeSession) return

      setDemoStep(1)
      setMessage('Step 1/3: generating suspicious activity…')

      const burstResponse = await api.post('/api/simulator/run', {
        scenario: 'SUSPICIOUS_BURST',
        sessionId: activeSession.id,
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

      const decoyResponse = await api.post('/api/simulator/run', {
        scenario: 'DECOY_INTERACTION',
        sessionId: activeSession.id,
      })
      setSimulationScorecardState((current) => ({
        sessionId: activeSession.id,
        items: [
          decoyResponse.data.scorecard,
          burstResponse.data.scorecard,
          ...(current.sessionId === activeSession.id ? current.items : []),
        ]
          .filter(Boolean)
          .slice(0, 10),
      }))

      await onRefresh()
      await Promise.all([loadInvestigation(activeSession.id), loadAlerts()])
      setDemoStep(3)
      setMessage(
        'Step 3/3: decoy interaction captured in the simulation session.'
      )
    } catch (error) {
      setMessage(
        error.response?.data?.message ||
          error.message ||
          'Unable to run the complete simulation'
      )
    } finally {
      setRunningScenario('')
    }
  }

  const downloadReport = async (format) => {
    try {
      const query =
        role !== 'USER' && investigationSessionId
          ? '?sessionId=' + encodeURIComponent(investigationSessionId)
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
              Review correlated evidence, record alert verdicts and reproduce
              the controlled detection-to-deception loop.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-[10px] font-black uppercase text-slate-400">
              Evidence {formatSessionId(investigationSessionId)}
            </span>
            {investigation?.session?.is_simulation === 1 && (
              <span className="rounded-full border border-purple-800 bg-purple-950/30 px-3 py-1.5 text-[10px] font-black uppercase text-purple-300">
                Simulation
              </span>
            )}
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
            Scenarios run in a dedicated synthetic USER session. They do not
            change your administrator session or real operating-system files.
          </span>
        </div>
      </div>

      {!targetIsOwnSession && (
        <div className="rounded-2xl border border-purple-900/50 bg-purple-950/10 p-5">
          <p className="text-sm font-bold text-purple-300">
            Read-only investigation
          </p>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            The selected session belongs to another user. Its evidence remains
            read-only; controlled scenarios below always use a separate
            synthetic USER session.
          </p>
        </div>
      )}

      {role === 'ADMIN' && (
        <SectionCard
          eyebrow="Controlled simulation"
          title="Reproduce the complete defensive loop"
          description="Generate synthetic activity in an isolated USER session, separate from the administrator account."
        >
          <div className="mb-5 flex flex-col gap-3 rounded-xl border border-purple-900/50 bg-purple-950/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-purple-300">
                Simulation session
              </p>
              <p className="mt-2 text-sm font-bold text-white">
                {simulationSession
                  ? 'DecoyDesk Simulation · USER'
                  : 'No simulation session started'}
              </p>
              {simulationSession && (
                <p className="mt-1 text-[10px] text-slate-500">
                  {formatSessionId(simulationSession.id)} · isolated from Admin
                  activity
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => startSimulationSession(true)}
              disabled={startingSimulation || Boolean(runningScenario)}
              className="rounded-xl border border-purple-700 bg-purple-950/30 px-4 py-2.5 text-xs font-black text-purple-200 hover:bg-purple-900/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {startingSimulation
                ? 'Starting…'
                : simulationSession
                  ? 'Start fresh simulation'
                  : 'Start simulation session'}
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            <ScenarioButton
              label="Normal employee"
              loading={runningScenario === 'NORMAL_ACTIVITY'}
              disabled={Boolean(runningScenario) || startingSimulation}
              onClick={() => runScenario('NORMAL_ACTIVITY')}
            />
            <ScenarioButton
              label="Suspicious burst"
              loading={runningScenario === 'SUSPICIOUS_BURST'}
              disabled={Boolean(runningScenario) || startingSimulation}
              onClick={() => runScenario('SUSPICIOUS_BURST')}
            />
            <ScenarioButton
              label="Credential abuse"
              loading={runningScenario === 'CREDENTIAL_ABUSE'}
              disabled={Boolean(runningScenario) || startingSimulation}
              onClick={() => runScenario('CREDENTIAL_ABUSE')}
            />
            <ScenarioButton
              label="Privilege abuse"
              loading={runningScenario === 'PRIVILEGE_ABUSE'}
              disabled={Boolean(runningScenario) || startingSimulation}
              onClick={() => runScenario('PRIVILEGE_ABUSE')}
            />
            <ScenarioButton
              label="Decoy interaction"
              loading={runningScenario === 'DECOY_INTERACTION'}
              disabled={Boolean(runningScenario) || startingSimulation}
              onClick={() => runScenario('DECOY_INTERACTION')}
            />
            <ScenarioButton
              label="Run complete simulation"
              loading={runningScenario === 'FULL_ATTACK_CHAIN'}
              disabled={Boolean(runningScenario) || startingSimulation}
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

          {simulationScorecards.length > 0 && (
            <div className="mt-6 rounded-2xl border border-purple-900/50 bg-slate-950/60 p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-purple-300">
                    Scenario outcome scorecard
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Evidence-based checks for detection, risk, policy, alert and
                    simulation integrity.
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 px-3 py-1 text-[10px] font-bold text-slate-400">
                  Latest {Math.min(simulationScorecards.length, 10)}
                </span>
              </div>
              <div className="space-y-3">
                {simulationScorecards.slice(0, 5).map((scorecard, index) => (
                  <article
                    key={scorecard.auditId || scorecard.scenario + '-' + index}
                    className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-black text-white">
                          {String(scorecard.scenario || 'Scenario').replaceAll(
                            '_',
                            ' '
                          )}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-500">
                          Final state: {scorecard.finalState?.riskLevel || '—'}{' '}
                          · {scorecard.finalState?.mode || '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-black text-white">
                          {scorecard.score ?? 0}
                          <span className="text-xs font-bold text-slate-500">
                            {' '}
                            / 100
                          </span>
                        </p>
                        <p
                          className={`text-[10px] font-black uppercase ${scorecard.result === 'PASS' ? 'text-emerald-300' : 'text-amber-300'}`}
                        >
                          {scorecard.result === 'PASS'
                            ? 'All checks passed'
                            : 'Review required'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                      {Object.entries(scorecard.metrics || {}).map(
                        ([key, metric]) => (
                          <div
                            key={key}
                            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold capitalize text-slate-400">
                                {key}
                              </span>
                              <span
                                className={`text-xs font-black ${metric.passed ? 'text-emerald-300' : 'text-rose-300'}`}
                              >
                                {metric.passed ? '✓' : '×'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-bold text-white">
                              {metric.points}/{metric.maxPoints}
                            </p>
                          </div>
                        )
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <p className="mt-3 text-[10px] leading-5 text-slate-500">
                This measures scenario-engine consistency, not human analyst
                skill or real-world security coverage.
              </p>
            </div>
          )}
        </SectionCard>
      )}

      {role !== 'USER' && (
        <SectionCard
          eyebrow="Admin investigation review"
          title="Security alert reviews"
          description="Record a verdict and note after examining the available evidence. Every review is saved to the audit trail."
        >
          {alerts.length ? (
            <div className="space-y-3">
              {alerts.slice(0, 8).map((alert) => (
                <AlertReviewCard
                  key={alert.id}
                  alert={alert}
                  onReview={reviewAlert}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No security alerts recorded"
              text="Alerts will appear here after a detection rule matches activity."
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
                <EvidenceSummary
                  detection={detection}
                  riskAssessment={findRiskAssessment(
                    detection,
                    investigation?.riskTimeline || []
                  )}
                  relatedAlert={(investigation?.alerts || []).find(
                    (alert) => alert.detection_id === detection.id
                  )}
                  policyTransition={findPolicyTransition(
                    detection,
                    findRiskAssessment(
                      detection,
                      investigation?.riskTimeline || []
                    ),
                    investigation?.auditLogs || []
                  )}
                />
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

const REVIEW_OUTCOMES = [
  ['CONFIRMED_SUSPICIOUS', 'Confirmed suspicious'],
  ['BENIGN', 'Benign activity'],
  ['FALSE_POSITIVE', 'False positive'],
  ['NEEDS_FOLLOW_UP', 'Needs follow-up'],
]

const DETECTION_EXPLANATIONS = {
  SUCCESSFUL_LOGIN_AFTER_IP_SPRAY:
    'A successful login followed failed login attempts across multiple usernames from the same source IP.',
  RAPID_ASSET_SEARCH:
    'Repeated workspace searches were recorded in a short period.',
  DECOY_ASSET_INTERACTION: 'A file from the deception workspace was opened.',
  SENSITIVE_ASSET_BURST:
    'Several sensitive workspace files were viewed in a short period.',
  VIEW_THEN_DOWNLOAD:
    'A file was downloaded after it had been viewed in the same session.',
  EXFILTRATION_PATTERN: 'Multiple viewed files were subsequently downloaded.',
  DOWNLOAD_BURST: 'Several distinct files were downloaded in a short period.',
  DECOY_DOWNLOAD: 'A file from the deception workspace was downloaded.',
  SENSITIVE_ASSET_DOWNLOAD: 'A high-sensitivity workspace file was downloaded.',
  CREDENTIAL_ACCESS_BURST: 'Repeated credential-access actions were recorded.',
  PRIVILEGE_ABUSE_ATTEMPT:
    'Repeated simulated privileged actions were recorded.',
  DECOY_PORTAL_INTERACTION: 'The synthetic deception portal was used.',
}

function AlertReviewCard({ alert, onReview }) {
  const [outcome, setOutcome] = useState('CONFIRMED_SUSPICIOUS')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const canReview = ['OPEN', 'ACKNOWLEDGED'].includes(alert.status)

  const submitReview = async (event) => {
    event.preventDefault()
    if (!note.trim() || saving || !canReview) return

    setSaving(true)
    try {
      const saved = await onReview(alert.id, outcome, note.trim())
      if (saved) setNote('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-amber-800 px-2.5 py-1 text-[10px] font-black text-amber-300">
          {alert.severity}
        </span>
        <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-bold text-slate-400">
          {alert.status}
        </span>
        {alert.is_simulation === 1 && (
          <span className="rounded-full border border-purple-800 bg-purple-950/30 px-2.5 py-1 text-[10px] font-black text-purple-300">
            SIMULATION
          </span>
        )}
        <span className="ml-auto text-[10px] text-slate-600">
          {alert.username || 'Unknown user'}
        </span>
      </div>

      <h3 className="mt-3 text-sm font-black text-white">
        {alert.title || 'Security alert'}
      </h3>
      <p className="mt-1 text-xs leading-5 text-slate-400">
        {alert.message || 'No additional alert details were recorded.'}
      </p>
      <p className="mt-2 text-[10px] text-slate-600">
        {alert.created_at ? new Date(alert.created_at).toLocaleString() : ''}
      </p>

      {alert.review && (
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-300">
            Latest review · {reviewOutcomeLabel(alert.review.outcome)}
          </p>
          <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-300">
            {alert.review.note}
          </p>
          <p className="mt-2 text-[10px] text-slate-600">
            {alert.review.reviewer || 'Admin'} ·{' '}
            {alert.review.reviewedAt
              ? new Date(alert.review.reviewedAt).toLocaleString()
              : ''}
          </p>
        </div>
      )}

      {canReview ? (
        <form onSubmit={submitReview} className="mt-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_2fr]">
            <label className="block text-xs font-bold text-slate-400">
              Review outcome
              <select
                value={outcome}
                onChange={(event) => setOutcome(event.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-700"
              >
                {REVIEW_OUTCOMES.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-400">
              Investigation note <span className="text-rose-400">*</span>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, 1000))}
                maxLength={1000}
                rows={2}
                required
                placeholder="Explain why you selected this outcome..."
                className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-700"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-slate-600">
              {note.trim().length}/1000 characters · saved with your Admin
              identity
            </span>
            <button
              type="submit"
              disabled={!note.trim() || saving}
              className="rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-black text-white hover:bg-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving review…' : 'Record review'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-500">
          This alert is closed. Its recorded review remains in the audit trail.
        </p>
      )}
    </article>
  )
}

function reviewOutcomeLabel(outcome) {
  return (
    REVIEW_OUTCOMES.find(([value]) => value === outcome)?.[1] ||
    'Review recorded'
  )
}

function findRiskAssessment(detection, riskTimeline) {
  return (
    riskTimeline.find((assessment) => {
      const reasons = safeJson(assessment.reasons_json)
      return (
        Array.isArray(reasons) &&
        reasons.some((reason) => reason.detectionId === detection.id)
      )
    }) || null
  )
}

function findPolicyTransition(detection, riskAssessment, auditLogs) {
  if (!riskAssessment) return null

  const detectionTime = parseDatabaseTimestamp(detection.created_at)
  if (!Number.isFinite(detectionTime)) return null

  return (
    auditLogs
      .filter((entry) => entry.action === 'POLICY_MODE_CHANGE')
      .map((entry) => {
        const details = safeJson(entry.details_json)
        const entryTime = parseDatabaseTimestamp(entry.created_at)
        return {
          details,
          createdAt: entry.created_at,
          difference: entryTime - detectionTime,
        }
      })
      .filter(
        (entry) =>
          entry.details.riskScore === riskAssessment.risk_score &&
          entry.details.riskLevel === riskAssessment.risk_level &&
          Number.isFinite(entry.difference) &&
          entry.difference >= 0 &&
          entry.difference <= 5000
      )
      .sort((left, right) => left.difference - right.difference)[0] || null
  )
}

function parseDatabaseTimestamp(value) {
  if (!value) return Number.NaN
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z'
  return Date.parse(normalized)
}

function EvidenceSummary({
  detection,
  riskAssessment,
  relatedAlert,
  policyTransition,
}) {
  const evidence = safeJson(detection.evidence_json)
  const facts = []
  const addFact = (label, value) => {
    if (value === undefined || value === null || value === '') return
    facts.push([label, String(value)])
  }

  addFact('Risk contribution', '+' + detection.risk_impact)
  if (riskAssessment) {
    addFact('Session risk after detection', riskAssessment.risk_score + '/100')
    addFact('Risk level after detection', riskAssessment.risk_level)
  }
  if (relatedAlert) {
    addFact('Linked alert', '#' + relatedAlert.id + ' · ' + relatedAlert.status)
    addFact('Alert severity', relatedAlert.severity)
  }
  addFact('Threshold', evidence.threshold)
  addFact(
    'Detection window',
    evidence.windowSeconds === undefined
      ? undefined
      : evidence.windowSeconds + ' seconds'
  )
  addFact('Observed count', evidence.observedCount)
  addFact('Event type', evidence.eventType)
  addFact('Action', evidence.action)
  addFact('File', evidence.assetName)
  addFact('Asset ID', evidence.assetId)
  addFact('Sensitivity', evidence.sensitivity)
  addFact('Workspace', evidence.workspaceType)
  addFact('Source', evidence.source)
  addFact('Observed at', evidence.observedAt)
  addFact(
    'Viewed-and-downloaded files',
    evidence.distinctViewedAndDownloadedFiles
  )
  addFact('Viewed at', evidence.view?.observedAt)
  addFact('Downloaded at', evidence.download?.observedAt)

  const relatedItems = []
  if (Array.isArray(evidence.assets)) {
    evidence.assets.forEach((asset) => {
      const name = asset.assetName || asset.name || asset.id
      if (name) {
        relatedItems.push({
          name,
          detail: [asset.sensitivity, asset.workspaceType]
            .filter(Boolean)
            .join(' · '),
          time: asset.observedAt,
        })
      }
    })
  }
  if (Array.isArray(evidence.events)) {
    evidence.events.forEach((event) => {
      const name = event.assetName || event.action || event.eventId
      if (name) {
        relatedItems.push({
          name,
          detail: [event.action, event.sensitivity, event.workspaceType]
            .filter(Boolean)
            .join(' · '),
          time: event.observedAt,
        })
      }
    })
  }

  const explanation =
    DETECTION_EXPLANATIONS[detection.rule_name] ||
    'The configured detection rule matched the recorded session activity.'

  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-300">
        Why this detection fired
      </p>
      <p className="mt-2 text-xs leading-5 text-slate-300">{explanation}</p>

      {policyTransition?.details && (
        <div className="mt-3 rounded-xl border border-purple-900/50 bg-purple-950/10 px-3 py-3">
          <p className="text-[10px] font-black uppercase tracking-wide text-purple-300">
            Policy response
          </p>
          <p className="mt-2 text-sm font-bold text-slate-200">
            {policyTransition.details.previousMode || 'Previous mode'} →{' '}
            {policyTransition.details.newMode || 'Updated mode'}
          </p>
          {policyTransition.details.policy && (
            <p className="mt-1 text-xs text-slate-400">
              {policyTransition.details.policy}
            </p>
          )}
          {policyTransition.details.reason && (
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {policyTransition.details.reason}
            </p>
          )}
          {policyTransition.createdAt && (
            <p className="mt-2 text-[10px] text-slate-600">
              Recorded{' '}
              {new Date(
                parseDatabaseTimestamp(policyTransition.createdAt)
              ).toLocaleString()}
            </p>
          )}
        </div>
      )}

      {facts.length > 0 ? (
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-950/70 px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wide text-slate-600">
                {label}
              </dt>
              <dd className="mt-1 break-words text-xs font-semibold text-slate-300">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          No structured evidence fields were recorded for this detection.
        </p>
      )}

      {relatedItems.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">
            Related activity
          </p>
          <ul className="mt-2 space-y-2">
            {relatedItems.slice(0, 6).map((item, index) => (
              <li
                key={item.name + '-' + index}
                className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2"
              >
                <p className="break-words text-xs font-bold text-slate-300">
                  {item.name}
                </p>
                {item.detail && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    {item.detail}
                  </p>
                )}
                {item.time && (
                  <p className="mt-1 text-[10px] text-slate-600">
                    {new Date(item.time).toLocaleString()}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {relatedItems.length > 6 && (
            <p className="mt-2 text-[10px] text-slate-500">
              And {relatedItems.length - 6} more related records.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function ScenarioButton({ label, loading, disabled, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading || disabled}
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
