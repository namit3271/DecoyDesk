import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'

function MitrePanel({ sessionId, ownSessionId }) {
  const [mappings, setMappings] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  const loadMappings = useCallback(async () => {
    setLoading(true)
    setMessage('')

    try {
      const query =
        sessionId && sessionId !== ownSessionId
          ? '?sessionId=' + encodeURIComponent(sessionId)
          : ''
      const response = await api.get('/api/mitre' + query)
      setMappings(response.data.mappings)
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to load MITRE mapping'
      )
    } finally {
      setLoading(false)
    }
  }, [ownSessionId, sessionId])

  useEffect(() => {
    if (!sessionId) return

    const timer = window.setTimeout(() => {
      loadMappings()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [sessionId, loadMappings])

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-emerald-400">
            ATT&CK simulation map
          </p>
          <h2 className="mt-1 text-2xl font-semibold">
            MITRE ATT&CK behaviour mapping
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Observed session behaviour is mapped to MITRE ATT&CK techniques as
            an educational analogue. DecoyDesk does not execute the real
            techniques against the operating system.
          </p>
        </div>

        <button
          type="button"
          onClick={loadMappings}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          Refresh map
        </button>
      </div>

      {message && <p className="mt-5 text-sm text-red-400">{message}</p>}

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">
          Loading technique mapping...
        </p>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {mappings.map((mapping) => (
            <article
              key={mapping.techniqueId}
              className="rounded-xl border border-slate-800 bg-slate-950 p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-emerald-400">
                    {mapping.techniqueId}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-white">
                    {mapping.techniqueName}
                  </h3>
                </div>
                <span
                  className={`rounded-full border px-2 py-1 text-[10px] uppercase tracking-wide ${
                    mapping.observed
                      ? 'border-red-800 text-red-300'
                      : 'border-slate-700 text-slate-500'
                  }`}
                >
                  {mapping.observed ? 'Observed' : 'Not observed'}
                </span>
              </div>

              <p className="mt-3 text-xs uppercase tracking-wide text-slate-600">
                {mapping.tactic}
              </p>

              <p className="mt-3 text-sm text-slate-300">{mapping.behavior}</p>

              <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900 p-3">
                <p className="text-xs text-slate-500">Trigger</p>
                <p className="mt-1 text-sm text-slate-300">{mapping.trigger}</p>
              </div>

              <p className="mt-4 text-xs leading-5 text-slate-600">
                {mapping.note}
              </p>
            </article>
          ))}
        </div>
      )}

      <div className="mt-6 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-4">
        <p className="text-sm font-semibold text-emerald-300">
          Simulation-only safety boundary
        </p>
        <p className="mt-1 text-sm text-slate-400">
          All observed behaviours come from synthetic accounts, workspace
          assets, audit events and controlled scenario simulation inside
          DecoyDesk.
        </p>
      </div>
    </section>
  )
}

export default MitrePanel
