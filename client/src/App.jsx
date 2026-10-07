import { useEffect, useState } from 'react'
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
  const [sessionCount, setSessionCount] = useState(0)
  const [selectedAsset, setSelectedAsset] = useState(null)
  const [workspaceLoading, setWorkspaceLoading] = useState(false)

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
        sessionStorage.removeItem('decoydesk_token')
        setCurrentUser(null)
        setCurrentSession(null)
      }
    }

    initializeApp()
  }, [])

  const sessionId = currentSession?.id

  useEffect(() => {
    if (!currentUser || !sessionId) return

    const loadCurrentWorkspace = async () => {
      setWorkspaceLoading(true)

      try {
        const [workspaceResponse, sessionsResponse] = await Promise.all([
          api.get('/api/workspace'),
          api.get('/api/auth/sessions'),
        ])

        setWorkspace(workspaceResponse.data)
        setSessionCount(sessionsResponse.data.sessions.length)
      } catch (error) {
        if (error.response?.status === 401) {
          sessionStorage.removeItem('decoydesk_token')
          setCurrentUser(null)
          setCurrentSession(null)
          setWorkspace(null)
        }

        setLoginMessageType('error')
        setLoginMessage(
          error.response?.data?.message || 'Unable to load the workspace'
        )
      } finally {
        setWorkspaceLoading(false)
      }
    }

    loadCurrentWorkspace()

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
        sessionStorage.removeItem('decoydesk_token')
        setCurrentUser(null)
        setCurrentSession(null)
        setWorkspace(null)
      }
    }, 30000)

    return () => window.clearInterval(heartbeatTimer)
  }, [currentUser, sessionId])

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
        'Authenticated successfully. Initial risk assessment completed.'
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
      // Clear the local session even if the backend is unavailable.
    } finally {
      sessionStorage.removeItem('decoydesk_token')
      setCurrentUser(null)
      setCurrentSession(null)
      setWorkspace(null)
      setSelectedAsset(null)
      setSessionCount(0)
      setLoginMessageType('success')
      setLoginMessage('Session ended')
    }
  }

  const handleAssetOpen = async (assetId) => {
    try {
      const response = await api.get('/api/workspace/assets/' + assetId)
      setSelectedAsset(response.data.asset)
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(
        error.response?.data?.message || 'Unable to open this asset'
      )
    }
  }

  return (
    <section className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide">DECOYDESK</h1>
          <p className="mt-2 text-slate-400">
            Interactive Cyber-Deception And Attack Analysis
          </p>
          <p
            className={`mt-3 text-sm font-medium ${
              backendStatus === 'online'
                ? 'text-green-400'
                : backendStatus === 'offline'
                  ? 'text-red-400'
                  : 'text-yellow-400'
            }`}
          >
            Backend: {backendStatus}
          </p>
        </header>

        {currentUser && currentSession ? (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-sm text-slate-400">Authenticated user</p>
                  <h2 className="mt-1 text-2xl font-semibold">
                    {currentUser.username}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Session: {currentSession.id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-700 px-4 py-2 font-semibold text-slate-200 transition hover:bg-slate-800"
                >
                  Logout
                </button>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Role
                  </p>
                  <p className="mt-1 font-semibold text-blue-300">
                    {currentUser.role}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Risk
                  </p>
                  <p className="mt-1 font-semibold text-green-300">
                    {currentSession.riskLevel} ({currentSession.riskScore})
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Mode
                  </p>
                  <p className="mt-1 font-semibold text-purple-300">
                    {currentSession.mode}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">
                    Sessions
                  </p>
                  <p className="mt-1 font-semibold text-cyan-300">
                    {sessionCount}
                  </p>
                </div>
              </div>

              {currentSession.reasons?.length > 0 && (
                <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <p className="text-sm font-semibold text-slate-200">
                    Initial Risk Evidence
                  </p>
                  <div className="mt-3 space-y-2">
                    {currentSession.reasons.map((reason) => (
                      <div
                        key={reason.signal}
                        className="flex flex-col gap-1 rounded-lg border border-slate-800 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <span className="text-sm text-slate-300">
                          {reason.signal}
                        </span>
                        <span className="text-xs text-slate-500">
                          +{reason.impact} risk
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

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
                <div className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">
                  Synthetic data only
                </div>
              </div>

              {workspaceLoading ? (
                <p className="mt-8 text-sm text-slate-400">
                  Provisioning workspace...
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

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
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
                </div>

                <p className="mt-5 rounded-lg border border-slate-800 bg-slate-950 p-4 text-sm text-slate-400">
                  This is a controlled synthetic resource. Real operating-system
                  files are not modified by DecoyDesk.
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
