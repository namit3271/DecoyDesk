import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { EmptyState, SectionCard } from './DashboardPrimitives'
import { formatSessionId } from './dashboardUtils'

function SessionMonitor({ currentSessionId, onSelectSession, onRefresh }) {
  const [sessions, setSessions] = useState([])
  const [filter, setFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [busySession, setBusySession] = useState('')

  const load = useCallback(async () => {
    setLoading(true)

    try {
      const response = await api.get('/api/analyst/sessions')
      setSessions(response.data.sessions)
      setMessage('')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load sessions')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      load()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [load])

  const filteredSessions = useMemo(() => {
    const query = search.trim().toLowerCase()

    return sessions.filter((session) => {
      const matchesFilter =
        filter === 'ALL' ||
        (filter === 'ACTIVE' && session.status === 'ACTIVE') ||
        (filter === 'HIGH' &&
          ['HIGH', 'CRITICAL'].includes(session.risk_level)) ||
        (filter === 'DECEPTION' && session.mode === 'DECEPTION')

      const haystack = [
        session.username,
        session.role,
        session.risk_level,
        session.mode,
        session.id,
      ]
        .join(' ')
        .toLowerCase()

      return matchesFilter && (!query || haystack.includes(query))
    })
  }, [filter, search, sessions])

  const terminate = async (sessionId) => {
    if (sessionId === currentSessionId) {
      setMessage('The current analyst/admin session cannot be terminated here.')
      return
    }

    setBusySession(sessionId)
    setMessage('')

    try {
      await api.post('/api/analyst/sessions/' + sessionId + '/terminate')
      setMessage(
        'Session terminated and the action was added to the audit trail.'
      )
      await Promise.all([load(), onRefresh()])
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to terminate session')
    } finally {
      setBusySession('')
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Security operations"
        title="Session Monitor"
        description="Every authenticated account can have multiple sessions. Risk is evaluated per session, while role controls permissions. Controlled simulation sessions are labelled separately."
        actions={
          <button
            type="button"
            onClick={load}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      >
        <div className="grid gap-3 md:grid-cols-[1.6fr_1fr]">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search user, role, risk, mode or session ID"
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-emerald-700"
          />
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none"
          >
            <option value="ALL">All sessions</option>
            <option value="ACTIVE">Active</option>
            <option value="HIGH">High risk</option>
            <option value="DECEPTION">Deception mode</option>
          </select>
        </div>

        {message && (
          <div className="mt-4 rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm text-red-300">
            {message}
          </div>
        )}

        <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-800">
          {filteredSessions.length ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-950 text-[10px] uppercase tracking-[0.18em] text-slate-600">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Investigation</th>
                </tr>
              </thead>
              <tbody>
                {filteredSessions.map((session) => {
                  const selected = session.id === currentSessionId
                  const riskClass =
                    session.risk_level === 'CRITICAL' ||
                    session.risk_level === 'HIGH'
                      ? 'text-red-300'
                      : session.risk_level === 'MEDIUM'
                        ? 'text-amber-300'
                        : 'text-emerald-300'

                  return (
                    <tr
                      key={session.id}
                      className={`border-t border-slate-800 ${selected ? 'bg-emerald-950/15' : 'bg-slate-900/40'}`}
                    >
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-slate-200">
                            {session.username || 'User #' + session.user_id}
                          </p>
                          {session.is_simulation === 1 && (
                            <span className="rounded-full border border-purple-800 bg-purple-950/30 px-2 py-0.5 text-[9px] font-black uppercase text-purple-300">
                              Simulation
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[10px] text-slate-600">
                          {formatSessionId(session.id)}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-400">
                        {session.role}
                      </td>
                      <td
                        className={`px-4 py-4 text-xs font-black ${riskClass}`}
                      >
                        {session.risk_score} · {session.risk_level}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-400">
                        {session.mode}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500">
                        {session.status}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectSession(session.id)}
                            className="rounded-lg border border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-950/30"
                          >
                            {selected ? 'Selected' : 'Inspect'}
                          </button>
                          {session.status === 'ACTIVE' && !selected && (
                            <button
                              type="button"
                              onClick={() => terminate(session.id)}
                              disabled={busySession === session.id}
                              className="rounded-lg border border-red-800 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-950/20 disabled:opacity-50"
                            >
                              {busySession === session.id
                                ? 'Ending…'
                                : 'Terminate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <EmptyState
              title="No matching sessions"
              text="Try changing the filter or search query."
            />
          )}
        </div>
      </SectionCard>

      <section className="grid gap-3 md:grid-cols-3">
        <Stat label="Total sessions" value={sessions.length} />
        <Stat
          label="High risk"
          value={
            sessions.filter((item) =>
              ['HIGH', 'CRITICAL'].includes(item.risk_level)
            ).length
          }
        />
        <Stat
          label="Deception"
          value={sessions.filter((item) => item.mode === 'DECEPTION').length}
        />
      </section>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-600">
        {label}
      </p>
      <p className="mt-2 text-2xl font-black text-white">{value}</p>
    </div>
  )
}

export default SessionMonitor
