import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'

function parseJson(value) {
  try {
    return JSON.parse(value || '{}')
  } catch {
    return {}
  }
}

function SecurityTools({ role, onRefresh }) {
  const [investigation, setInvestigation] = useState(null)
  const [search, setSearch] = useState('')
  const [eventType, setEventType] = useState('')
  const [severity, setSeverity] = useState('')
  const [runningScenario, setRunningScenario] = useState('')
  const [demoStep, setDemoStep] = useState(0)
  const [message, setMessage] = useState('')
  const [rules, setRules] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [ruleName, setRuleName] = useState('')
  const [ruleDescription, setRuleDescription] = useState('')

  const loadInvestigation = useCallback(async () => {
    const params = new URLSearchParams()

    if (search.trim()) params.set('search', search.trim())
    if (eventType) params.set('eventType', eventType)
    if (severity) params.set('severity', severity)

    const response = await api.get(
      '/api/investigation' + (params.toString() ? '?' + params : '')
    )

    setInvestigation(response.data)
  }, [search, eventType, severity])

  const loadAdminTools = useCallback(async () => {
    if (role !== 'ADMIN') return

    const [rulesResponse, auditResponse] = await Promise.all([
      api.get('/api/admin/detection-rules'),
      api.get('/api/admin/audit-logs?limit=20'),
    ])

    setRules(rulesResponse.data.rules)
    setAuditLogs(auditResponse.data.logs)
  }, [role])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadInvestigation().catch(() => {
        setMessage('Unable to load investigation data')
      })
    }, 0)

    const adminTimer = window.setTimeout(() => {
      loadAdminTools().catch(() => {
        setMessage('Unable to load admin security tools')
      })
    }, 0)

    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(adminTimer)
    }
  }, [loadInvestigation, loadAdminTools])

  const runScenario = async (scenario) => {
    setRunningScenario(scenario)
    setMessage('')

    try {
      const response = await api.post('/api/simulator/run', { scenario })
      const detections = response.data.steps.flatMap(
        (step) => step.detections || []
      )

      setMessage(
        detections.length
          ? 'Scenario completed and security pipeline produced detections.'
          : 'Scenario completed and activity was recorded.'
      )

      await Promise.all([onRefresh(), loadInvestigation(), loadAdminTools()])
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to run scenario'
      )
    } finally {
      setRunningScenario('')
    }
  }

  const runFullAttackChain = async () => {
    setRunningScenario('FULL_ATTACK_CHAIN')
    setDemoStep(1)
    setMessage('Step 1/3: generating suspicious activity...')

    try {
      const burstResponse = await api.post('/api/simulator/run', {
        scenario: 'SUSPICIOUS_BURST',
      })

      const burstDetections = burstResponse.data.steps.flatMap(
        (step) => step.detections || []
      )

      if (!burstDetections.length) {
        throw new Error('The suspicious-burst scenario did not produce a detection')
      }

      await onRefresh()
      setDemoStep(2)
      setMessage('Step 2/3: risk increased and deception policy was applied.')

      await api.post('/api/simulator/run', {
        scenario: 'DECOY_INTERACTION',
      })

      await onRefresh()
      setDemoStep(3)
      setMessage('Step 3/3: decoy interaction captured. Full attack story is ready for replay and analysis.')
      await Promise.all([loadInvestigation(), loadAdminTools()])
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

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const exportReport = async () => {
    try {
      const response = await api.get('/api/reports/incident')
      downloadBlob(
        new Blob([JSON.stringify(response.data, null, 2)], {
          type: 'application/json',
        }),
        'decoydesk-incident-report.json'
      )
      setMessage('JSON incident report exported successfully.')
    } catch {
      setMessage('Unable to export incident report')
    }
  }

  const exportEvidenceCsv = async () => {
    try {
      const response = await api.get('/api/reports/incident.csv', {
        responseType: 'blob',
      })
      downloadBlob(response.data, 'decoydesk-incident-evidence.csv')
      setMessage('CSV evidence export completed successfully.')
    } catch {
      setMessage('Unable to export CSV evidence')
    }
  }

  const createRule = async (event) => {
    event.preventDefault()

    try {
      const response = await api.post('/api/admin/detection-rules', {
        name: ruleName,
        description: ruleDescription,
        eventType: 'ASSET_VIEW',
        threshold: 3,
        windowSeconds: 60,
        riskImpact: 10,
        workspaceType: null,
      })

      setRules((previous) => [response.data.rule, ...previous])
      setRuleName('')
      setRuleDescription('')
      setMessage('Detection rule created successfully.')
      await loadAdminTools()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to create detection rule'
      )
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-amber-400">
            Scenario simulator
          </p>
          <h2 className="mt-1 text-2xl font-semibold">
            Controlled attack scenarios
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Generate synthetic activity without touching real operating-system files.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <ScenarioButton
            label="Simulate suspicious burst"
            loading={runningScenario === 'SUSPICIOUS_BURST'}
            onClick={() => runScenario('SUSPICIOUS_BURST')}
          />
          <ScenarioButton
            label="Simulate decoy interaction"
            loading={runningScenario === 'DECOY_INTERACTION'}
            onClick={() => runScenario('DECOY_INTERACTION')}
          />
          <ScenarioButton
            label="Run full attack chain"
            loading={runningScenario === 'FULL_ATTACK_CHAIN'}
            onClick={runFullAttackChain}
          />
          <button
            type="button"
            onClick={exportReport}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            Export JSON report
          </button>
          <button
            type="button"
            onClick={exportEvidenceCsv}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            Export CSV evidence
          </button>
        </div>

        {demoStep > 0 && (
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {[
              'Suspicious burst',
              'Risk + policy',
              'Decoy interaction',
            ].map((step, index) => (
              <div
                key={step}
                className={`rounded-lg border px-3 py-3 ${
                  demoStep >= index + 1
                    ? 'border-cyan-800 bg-cyan-950/30'
                    : 'border-slate-800 bg-slate-950'
                }`}
              >
                <p className="text-[10px] uppercase tracking-wide text-slate-500">
                  Step {index + 1}
                </p>
                <p className="mt-1 text-sm font-medium text-slate-200">
                  {step}
                </p>
              </div>
            ))}
          </div>
        )}

        {message && (
          <p className="mt-4 text-sm text-cyan-300">{message}</p>
        )}
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-400">
            Session investigation
          </p>
          <h2 className="mt-1 text-2xl font-semibold">
            Evidence explorer
          </h2>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search events, rules, assets..."
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-500"
          />
          <select
            value={eventType}
            onChange={(event) => setEventType(event.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
          >
            <option value="">All event types</option>
            <option value="ASSET_VIEW">ASSET_VIEW</option>
            <option value="USER_ACTION">USER_ACTION</option>
            <option value="WORKSPACE_OPEN">WORKSPACE_OPEN</option>
          </select>
          <select
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
          >
            <option value="">All alert severities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <Count label="Events" value={investigation?.counts.events || 0} />
          <Count label="Detections" value={investigation?.counts.detections || 0} />
          <Count label="Alerts" value={investigation?.counts.alerts || 0} />
          <Count label="Audit entries" value={investigation?.counts.auditLogs || 0} />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <EvidenceList
            title="Detections and evidence"
            empty="No matching detections."
          >
            {(investigation?.detections || []).map((detection) => {
              const evidence = parseJson(detection.evidence_json)

              return (
                <div
                  key={detection.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-white">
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
                  <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs text-slate-400">
                    {JSON.stringify(evidence, null, 2)}
                  </pre>
                </div>
              )
            })}
          </EvidenceList>

          <EvidenceList
            title="Alerts"
            empty="No matching alerts."
          >
            {(investigation?.alerts || []).map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-slate-800 bg-slate-950 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">{alert.title}</p>
                    <p className="mt-1 text-sm text-slate-400">
                      {alert.message}
                    </p>
                  </div>
                  <span className="text-xs uppercase text-red-300">
                    {alert.severity}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Status: {alert.status}
                </p>
              </div>
            ))}
          </EvidenceList>
        </div>
      </div>

      {role === 'ADMIN' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <p className="text-xs uppercase tracking-[0.2em] text-orange-400">
              Detection rule builder
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              Create a rule
            </h2>

            <form onSubmit={createRule} className="mt-5 space-y-3">
              <input
                value={ruleName}
                onChange={(event) => setRuleName(event.target.value)}
                placeholder="Rule name"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
              />
              <textarea
                value={ruleDescription}
                onChange={(event) => setRuleDescription(event.target.value)}
                placeholder="Rule description"
                required
                rows={3}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold hover:bg-orange-700"
              >
                Create count rule
              </button>
            </form>

            <div className="mt-6 space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="rounded-lg border border-slate-800 bg-slate-950 p-3"
                >
                  <p className="font-medium text-white">{rule.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    +{rule.risk_impact} risk · {rule.is_enabled ? 'Enabled' : 'Disabled'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <p className="text-xs uppercase tracking-[0.2em] text-red-400">
              Admin audit trail
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              Security actions
            </h2>

            <div className="mt-5 max-h-96 space-y-2 overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-800 bg-slate-950 p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-slate-200">
                      {log.action}
                    </p>
                    <span className="text-xs text-slate-500">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {log.target_type || 'SYSTEM'} {log.target_id || ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function ScenarioButton({ label, loading, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? 'Running...' : label}
    </button>
  )
}

function Count({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-cyan-200">{value}</p>
    </div>
  )
}

function EvidenceList({ title, empty, children }) {
  return (
    <div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-4 space-y-3">
        {children || <p className="text-sm text-slate-500">{empty}</p>}
      </div>
    </div>
  )
}

export default SecurityTools
