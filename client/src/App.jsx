import { useCallback, useEffect, useState } from 'react'
import Dashboard from './components/Dashboard'
import ReplayPanel from './components/ReplayPanel'
import SecurityTools from './components/SecurityTools'
import MitrePanel from './components/MitrePanel'
import StatusPill from './components/StatusPill'
import api from './services/api'

function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginMessage, setLoginMessage] = useState('')
  const [loginMessageType, setLoginMessageType] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [backendStatus, setBackendStatus] = useState('checking')
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [currentSession, setCurrentSession] = useState(null)
  const [workspace, setWorkspace] = useState(null)
  const [dashboardData, setDashboardData] = useState(null)
  const [selectedAsset, setSelectedAsset] = useState(null)
  const [dataLoading, setDataLoading] = useState(false)

  const sessionId = currentSession?.id

  const clearSession = () => {
    sessionStorage.removeItem('decoydesk_token')
    setCurrentUser(null)
    setCurrentSession(null)
    setWorkspace(null)
    setDashboardData(null)
    setSelectedAsset(null)
  }

  const loadSessionData = useCallback(async (activeSessionId) => {
    if (!activeSessionId) return

    setDataLoading(true)

    try {
      const [workspaceResponse, dashboardResponse] = await Promise.all([
        api.get('/api/workspace'),
        api.get('/api/dashboard'),
      ])

      setWorkspace(workspaceResponse.data)
      setDashboardData(dashboardResponse.data)
      setCurrentSession((previous) => ({
        ...previous,
        ...dashboardResponse.data.session,
        riskScore: dashboardResponse.data.session.risk_score,
        riskLevel: dashboardResponse.data.session.risk_level,
      }))
    } catch (error) {
      if (error.response?.status === 401) {
        clearSession()
        setLoginMessageType('error')
        setLoginMessage('Session expired or is no longer active')
      } else {
        setLoginMessageType('error')
        setLoginMessage(
          error.response?.data?.message || 'Unable to load session data'
        )
      }
    } finally {
      setDataLoading(false)
    }
  }, [])

  useEffect(() => {
    const initializeApp = async () => {
      try {
        const healthResponse = await api.get('/api/health')
        setBackendStatus(
          healthResponse.data.status === 'ok' ? 'online' : 'error'
        )

        const token = sessionStorage.getItem('decoydesk_token')
        if (!token) return

        const sessionResponse = await api.get('/api/auth/me')
        setCurrentUser(sessionResponse.data.user)
        setCurrentSession(sessionResponse.data.session)
      } catch {
        setBackendStatus('offline')
        clearSession()
      }
    }

    initializeApp()
  }, [])

  useEffect(() => {
    if (!sessionId) return

    const initialLoadTimer = window.setTimeout(() => {
      loadSessionData(sessionId)
    }, 0)

    const heartbeatTimer = window.setInterval(async () => {
      try {
        const response = await api.post('/api/auth/heartbeat')
        setCurrentSession((previous) => ({
          ...previous,
          riskScore: response.data.session.risk_score,
          riskLevel: response.data.session.risk_level,
          mode: response.data.session.mode,
          status: response.data.session.status,
          startedAt: response.data.session.started_at,
          lastActivityAt: response.data.session.last_activity_at,
        }))
      } catch {
        clearSession()
        setLoginMessageType('error')
        setLoginMessage('Session expired or the backend is unavailable')
      }
    }, 30000)

    return () => {
      window.clearTimeout(initialLoadTimer)
      window.clearInterval(heartbeatTimer)
    }
  }, [sessionId, loadSessionData])

  const handleLogin = async (event) => {
    event.preventDefault()
    setLoginMessage('')
    setLoginMessageType('')

    if (!username.trim() || !password) {
      setLoginMessageType('error')
      setLoginMessage('Username and password are required')
      return
    }

    setIsLoggingIn(true)

    try {
      const response = await api.post('/api/auth/login', {
        username,
        password,
      })

      sessionStorage.setItem('decoydesk_token', response.data.token)
      setCurrentUser(response.data.user)
      setCurrentSession(response.data.session)
      setLoginMessageType('success')
      setLoginMessage(
        `Authenticated. Initial risk: ${response.data.session.riskLevel} (${response.data.session.riskScore}).`
      )
      setPassword('')
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(
        error.response?.data?.message || 'Unable to process login'
      )
    } finally {
      setIsLoggingIn(false)
    }
  }

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout')
    } catch {
      // The local session is cleared even when the backend is unavailable.
    } finally {
      clearSession()
      setLoginMessageType('success')
      setLoginMessage('Session ended')
    }
  }

  const handleAssetOpen = async (assetId) => {
    try {
      const response = await api.post('/api/workspace/assets/' + assetId + '/open')

      const detectionCount = response.data.event?.detections?.length || 0
      const policyCount = response.data.event?.policyChanges?.length || 0

      if (detectionCount > 0 || policyCount > 0) {
        setLoginMessageType('success')
        setLoginMessage(
          'Security pipeline updated. Detection, risk and policy evaluation completed.'
        )
      }

      await loadSessionData(sessionId)
      const asset = response.data.asset
      setSelectedAsset(asset)
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(
        error.response?.data?.message || 'Unable to open this asset'
      )
    }
  }

  return (
    <section className="min-h-screen bg-slate-950 px-4 py-8 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <div className="flex flex-col gap-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 rounded-full bg-cyan-400 shadow-lg shadow-cyan-400/40" />
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-300">
                  Security Operations Lab
                </p>
              </div>
              <h1 className="mt-2 text-4xl font-bold tracking-tight text-white sm:text-5xl">
                DECOYDESK
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-400">
                Interactive cyber-deception and attack-analysis platform.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <StatusPill
                label="Backend"
                value={backendStatus}
                tone={
                  backendStatus === 'online'
                    ? 'green'
                    : backendStatus === 'offline'
                      ? 'red'
                      : 'amber'
                }
              />
              {currentUser && (
                <StatusPill label="Role" value={currentUser.role} tone="blue" />
              )}
              {currentSession && (
                <StatusPill
                  label="Mode"
                  value={currentSession.mode}
                  tone={currentSession.mode === 'DECEPTION' ? 'red' : 'slate'}
                />
              )}
              {window.decoyDesk?.desktop && (
                <StatusPill label="Runtime" value="Electron" tone="purple" />
              )}
            </div>
          </div>

          {currentSession && (
            <section className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                    Session risk
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    Session {currentSession.id.slice(0, 8)} · {currentSession.status}
                  </p>
                </div>
                <p className="text-xl font-bold text-white">
                  {currentSession.riskScore ?? 0}
                  <span className="ml-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                    / 100 · {currentSession.riskLevel || 'LOW'}
                  </span>
                </p>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all duration-500"
                  style={{ width: `${Math.min(currentSession.riskScore ?? 0, 100)}%` }}
                />
              </div>
            </section>
          )}
        </header>

        {currentUser && currentSession && dashboardData ? (
          <div className="space-y-6">
            <Dashboard
              data={dashboardData}
              onRefresh={() => loadSessionData(sessionId)}
              onLogout={handleLogout}
            />

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Current workspace
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold">
                    {workspace?.workspaceType || 'Loading workspace...'}
                  </h2>
                </div>
                <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">
                  Session {currentSession.id.slice(0, 8)}...
                </span>
              </div>

              {dataLoading ? (
                <p className="mt-8 text-sm text-slate-400">
                  Refreshing security state...
                </p>
              ) : (
                <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {workspace?.assets?.map((asset) => (
                    <article
                      key={asset.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-4 transition hover:border-slate-600"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-base font-semibold text-white">
                            {asset.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {asset.type}
                          </p>
                        </div>
                        <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] uppercase tracking-wide text-slate-400">
                          {asset.sensitivity}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAssetOpen(asset.id)}
                        className="mt-4 w-full rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
                      >
                        View asset
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <ReplayPanel sessionId={sessionId} />

            <SecurityTools
              role={currentUser.role}
              onRefresh={() => loadSessionData(sessionId)}
            />

            <MitrePanel sessionId={sessionId} />

            {selectedAsset && (
              <section className="rounded-2xl border border-blue-900/50 bg-slate-900 p-6 shadow-xl">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-blue-400">
                      Synthetic asset preview
                    </p>
                    <h2 className="mt-1 text-xl font-semibold">
                      {selectedAsset.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAsset(null)}
                    className="text-sm text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Type</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {selectedAsset.type}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Sensitivity</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {selectedAsset.sensitivity}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Workspace</p>
                    <p className="mt-1 text-sm text-slate-200">
                      {selectedAsset.workspace_type}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Data reference</p>
                    <p className="mt-1 truncate text-sm text-slate-200">
                      {selectedAsset.data_reference}
                    </p>
                  </div>
                </div>

                <p className="mt-5 rounded-lg border border-slate-800 bg-slate-950 p-4 text-sm text-slate-400">
                  This is a controlled synthetic resource. DecoyDesk does not
                  modify real operating-system files.
                </p>
              </section>
            )}

            {loginMessage && (
              <p
                className={`text-sm ${
                  loginMessageType === 'success'
                    ? 'text-green-400'
                    : 'text-red-400'
                }`}
              >
                {loginMessage}
              </p>
            )}
          </div>
        ) : currentUser && currentSession ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <p className="text-sm text-slate-400">Loading dashboard...</p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <h2 className="text-2xl font-semibold">Secure Login</h2>

            <form onSubmit={handleLogin} className="mt-6">
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                autoComplete="username"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
              />

              <label className="mb-2 mt-4 block text-sm font-medium text-slate-300">
                Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="mt-2 text-sm text-blue-400 hover:text-blue-300"
              >
                {showPassword ? 'Hide password' : 'Show password'}
              </button>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2.5 font-semibold transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoggingIn ? 'Authenticating...' : 'Login'}
              </button>

              {loginMessage && (
                <p
                  className={`mt-3 text-sm ${
                    loginMessageType === 'success'
                      ? 'text-green-400'
                      : 'text-red-400'
                  }`}
                >
                  {loginMessage}
                </p>
              )}
            </form>
          </div>
        )}
      </div>
    </section>
  )
}

export default App
