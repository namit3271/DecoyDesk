import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
const Dashboard = lazy(() => import('./components/Dashboard'))
const ReplayPanel = lazy(() => import('./components/ReplayPanel'))
const SecurityTools = lazy(() => import('./components/SecurityTools'))
const MitrePanel = lazy(() => import('./components/MitrePanel'))
const WorkspaceExplorer = lazy(() => import('./components/WorkspaceExplorer'))
const AdminConsole = lazy(() => import('./components/AdminConsole'))
const SessionMonitor = lazy(() => import('./components/SessionMonitor'))
const GuidePanel = lazy(() => import('./components/GuidePanel'))
import StatusPill from './components/StatusPill'
import api from './services/api'

const ROLE_META = {
  USER: {
    label: 'Workspace User',
    description: 'Secure personal workspace',
    accent: 'cyan',
  },
  ANALYST: {
    label: 'Security Analyst',
    description: 'Detection & investigation console',
    accent: 'emerald',
  },
  ADMIN: {
    label: 'Security Administrator',
    description: 'Governance & operations command center',
    accent: 'orange',
  },
}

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
  const [dataLoading, setDataLoading] = useState(false)
  const [activeView, setActiveView] = useState('overview')
  const [targetSessionId, setTargetSessionId] = useState(null)

  const sessionId = currentSession?.id
  const role = currentUser?.role
  const roleMeta = role ? ROLE_META[role] : null
  const investigationSessionId =
    role === 'USER' ? sessionId : targetSessionId || sessionId

  const clearSession = useCallback(() => {
    sessionStorage.removeItem('decoydesk_token')
    setCurrentUser(null)
    setCurrentSession(null)
    setWorkspace(null)
    setDashboardData(null)
    setActiveView('overview')
    setTargetSessionId(null)
  }, [])

  const loadSessionData = useCallback(
    async (activeSessionId) => {
      if (!activeSessionId) return

      setDataLoading(true)

      try {
        await api.post('/api/workspace/open')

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
    },
    [clearSession]
  )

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
  }, [clearSession])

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
  }, [sessionId, loadSessionData, clearSession])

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
        'Authenticated. Initial risk: ' +
          response.data.session.riskLevel +
          ' (' +
          response.data.session.riskScore +
          ').'
      )
      setPassword('')
      setActiveView('overview')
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
      // Clear local state even when the backend is unavailable.
    } finally {
      clearSession()
      setLoginMessageType('success')
      setLoginMessage('Session ended')
    }
  }

  const navigation = useMemo(() => {
    if (role === 'USER') {
      return [
        { id: 'overview', label: 'My Dashboard', icon: '⌂' },
        { id: 'workspace', label: 'My Workspace', icon: '▦' },
        { id: 'guide', label: 'Security Guide', icon: '?' },
      ]
    }

    if (role === 'ANALYST') {
      return [
        { id: 'overview', label: 'SOC Overview', icon: '⌂' },
        { id: 'sessions', label: 'Session Monitor', icon: '◉' },
        { id: 'workspace', label: 'Workspace', icon: '▦' },
        { id: 'security', label: 'Security Center', icon: '◈' },
        { id: 'replay', label: 'Attack Replay', icon: '▶' },
        { id: 'mitre', label: 'MITRE Mapping', icon: '◎' },
        { id: 'guide', label: 'Security Guide', icon: '?' },
      ]
    }

    return [
      { id: 'overview', label: 'Command Center', icon: '⌂' },
      { id: 'sessions', label: 'Session Monitor', icon: '◉' },
      { id: 'workspace', label: 'Workspace', icon: '▦' },
      { id: 'security', label: 'Security Center', icon: '◈' },
      { id: 'replay', label: 'Attack Replay', icon: '▶' },
      { id: 'mitre', label: 'MITRE Mapping', icon: '◎' },
      { id: 'admin', label: 'Administration', icon: '⚙' },
      { id: 'guide', label: 'Security Guide', icon: '?' },
    ]
  }, [role])

  if (!currentUser || !currentSession || !dashboardData) {
    return (
      <LoginScreen
        username={username}
        password={password}
        showPassword={showPassword}
        isLoggingIn={isLoggingIn}
        backendStatus={backendStatus}
        message={loginMessage}
        messageType={loginMessageType}
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
        onTogglePassword={() => setShowPassword((value) => !value)}
        onSubmit={handleLogin}
      />
    )
  }

  return (
    <div className="min-h-screen bg-[#050816] text-white">
      <aside className="fixed inset-y-0 left-0 hidden w-72 border-r border-slate-800/90 bg-slate-950/95 p-5 lg:flex lg:flex-col">
        <BrandBlock />

        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <p className="text-[10px] uppercase tracking-[0.2em] text-slate-600">
            Signed in as
          </p>
          <p className="mt-2 truncate font-semibold text-white">
            {currentUser.username}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full border border-cyan-800 bg-cyan-950/30 px-2.5 py-1 text-[10px] font-bold uppercase text-cyan-300">
              {currentUser.role}
            </span>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${riskBadge(currentSession.riskLevel)}`}
            >
              {currentSession.riskLevel}
            </span>
          </div>
        </div>

        <nav className="mt-8 space-y-2">
          {navigation.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              active={activeView === item.id}
              onClick={() => setActiveView(item.id)}
            />
          ))}
        </nav>

        <div className="mt-auto">
          <div className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-[10px] uppercase tracking-[0.2em] text-slate-600">
              Session
            </p>
            <p className="mt-2 break-all text-xs text-slate-400">{sessionId}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all"
                style={{
                  width: Math.min(currentSession.riskScore || 0, 100) + '%',
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-300 transition hover:border-red-900 hover:bg-red-950/20 hover:text-red-300"
          >
            End session
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-72">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050816]/90 px-4 py-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                {roleMeta?.description}
              </p>
              <h1 className="mt-1 truncate text-lg font-bold text-white sm:text-xl">
                {navigation.find((item) => item.id === activeView)?.label ||
                  'Dashboard'}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <StatusPill
                label="API"
                value={backendStatus}
                tone={backendStatus === 'online' ? 'green' : 'red'}
              />
              <StatusPill
                label="Mode"
                value={currentSession.mode}
                tone={currentSession.mode === 'DECEPTION' ? 'red' : 'slate'}
              />
              <div className="hidden sm:block">
                <StatusPill
                  label="Risk"
                  value={currentSession.riskScore + '/100'}
                  tone={riskTone(currentSession.riskLevel)}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto lg:hidden">
            {navigation.map((item) => (
              <NavItem
                key={item.id}
                item={item}
                active={activeView === item.id}
                onClick={() => setActiveView(item.id)}
                compact
              />
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 rounded-xl border border-slate-800 px-3 py-2 text-xs font-semibold text-slate-400"
            >
              Exit
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] p-4 sm:p-6 xl:p-8">
          {dataLoading && (
            <div className="mb-4 rounded-xl border border-cyan-900/40 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-300">
              Updating live security state...
            </div>
          )}

          <Suspense
            fallback={
              <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/70 p-8">
                <div className="text-center">
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
                  <p className="mt-4 text-sm font-bold text-slate-300">
                    Loading DecoyDesk workspace…
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Preparing the selected security module.
                  </p>
                </div>
              </div>
            }
          >
            {activeView === 'overview' && (
              <Dashboard
                data={dashboardData}
                workspace={workspace}
                role={role}
                sessionId={sessionId}
                onRefresh={() => loadSessionData(sessionId)}
                onLogout={handleLogout}
                onNavigate={setActiveView}
                onSelectSession={(id) => setTargetSessionId(id)}
              />
            )}

            {activeView === 'workspace' && (
              <WorkspaceExplorer
                workspace={workspace}
                onRefresh={() => loadSessionData(sessionId)}
              />
            )}

            {activeView === 'security' && (
              <SecurityTools
                role={role}
                sessionId={investigationSessionId}
                ownSessionId={sessionId}
                onRefresh={() => loadSessionData(sessionId)}
                onNavigate={setActiveView}
              />
            )}

            {activeView === 'replay' && (
              <ReplayPanel
                sessionId={investigationSessionId}
                ownSessionId={sessionId}
              />
            )}

            {activeView === 'mitre' && (
              <MitrePanel
                sessionId={investigationSessionId}
                ownSessionId={sessionId}
              />
            )}

            {activeView === 'sessions' && role !== 'USER' && (
              <SessionMonitor
                currentSessionId={investigationSessionId}
                onSelectSession={setTargetSessionId}
                onRefresh={() => loadSessionData(sessionId)}
              />
            )}

            {activeView === 'admin' && role === 'ADMIN' && (
              <AdminConsole currentUser={currentUser} />
            )}

            {activeView === 'guide' && <GuidePanel role={role} />}
          </Suspense>

          {loginMessage && (
            <div
              className={`mt-6 rounded-xl border px-4 py-3 text-sm ${
                loginMessageType === 'success'
                  ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'
                  : 'border-red-900/50 bg-red-950/20 text-red-300'
              }`}
            >
              {loginMessage}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

function LoginScreen({
  username,
  password,
  showPassword,
  isLoggingIn,
  backendStatus,
  message,
  messageType,
  onUsernameChange,
  onPasswordChange,
  onTogglePassword,
  onSubmit,
}) {
  return (
    <main className="min-h-screen overflow-hidden bg-[#050816] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(34,211,238,0.12),transparent_28%),radial-gradient(circle_at_80%_10%,rgba(168,85,247,0.1),transparent_22%)]" />

      <div className="relative mx-auto flex min-h-screen max-w-6xl items-center justify-center p-5">
        <section className="grid w-full overflow-hidden rounded-[32px] border border-slate-800 bg-slate-950/90 shadow-2xl lg:grid-cols-[1.1fr_0.9fr]">
          <div className="hidden border-r border-slate-800 p-10 lg:block xl:p-14">
            <BrandBlock large />
            <div className="mt-20">
              <p className="text-sm font-semibold uppercase tracking-[0.24em] text-cyan-300">
                Interactive cyber-deception
              </p>
              <h1 className="mt-4 max-w-xl text-5xl font-black leading-tight text-white">
                Detect patterns.
                <br />
                Measure risk.
                <br />
                Adapt the workspace.
              </h1>
              <p className="mt-6 max-w-lg text-sm leading-7 text-slate-400">
                DecoyDesk demonstrates a complete defensive loop from
                authentication and event collection to detection, risk, policy,
                deception, investigation and reporting.
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-10">
            <div className="lg:hidden">
              <BrandBlock />
            </div>

            <div className="mt-8">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-600">
                Secure authentication
              </p>
              <h2 className="mt-2 text-3xl font-black text-white">
                Enter DecoyDesk
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Your session receives its own risk context and workspace mode.
              </p>
            </div>

            <form onSubmit={onSubmit} className="mt-8 space-y-5">
              <Field
                label="Username"
                value={username}
                onChange={onUsernameChange}
                placeholder="Enter username"
                autoComplete="username"
              />

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => onPasswordChange(event.target.value)}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 pr-20 text-sm text-white outline-none transition placeholder:text-slate-700 focus:border-cyan-700"
                  />
                  <button
                    type="button"
                    onClick={onTogglePassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-200"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn || backendStatus === 'offline'}
                className="w-full rounded-xl bg-cyan-500 px-4 py-3.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoggingIn ? 'Authenticating...' : 'Authenticate session'}
              </button>

              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs">
                <span className="text-slate-500">Backend</span>
                <span
                  className={
                    backendStatus === 'online'
                      ? 'text-emerald-300'
                      : 'text-red-300'
                  }
                >
                  {backendStatus}
                </span>
              </div>

              {message && (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    messageType === 'success'
                      ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'
                      : 'border-red-900/50 bg-red-950/20 text-red-300'
                  }`}
                >
                  {message}
                </div>
              )}
            </form>

            <p className="mt-8 text-center text-xs leading-5 text-slate-700">
              Synthetic training environment · no real operating-system files
              are modified
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}

function Field({ label, value, onChange, placeholder, autoComplete }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-slate-300">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-700 focus:border-cyan-700"
      />
    </div>
  )
}

function BrandBlock({ large = false }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500 text-lg font-black text-slate-950 shadow-lg shadow-cyan-500/20">
          D
        </div>
        <div>
          <p className="text-lg font-black tracking-[0.14em] text-white">
            DECOYDESK
          </p>
          <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-600">
            Cyber Deception Lab
          </p>
        </div>
      </div>
      {large && (
        <p className="mt-5 text-xs leading-5 text-slate-600">
          Interactive Cyber-Deception And Attack Analysis
        </p>
      )}
    </div>
  )
}

function NavItem({ item, active, onClick, compact = false }) {
  return (
    <button
      type="button"
      data-nav={item.id}
      aria-current={active ? 'page' : undefined}
      title={item.label}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition ${
        active
          ? 'border-cyan-800 bg-cyan-950/40 text-cyan-200 shadow-lg shadow-cyan-950/20'
          : 'border-transparent text-slate-500 hover:border-slate-800 hover:bg-slate-900 hover:text-slate-200'
      } ${compact ? 'min-w-max' : 'w-full'}`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950 text-xs">
        {item.icon}
      </span>
      <span>{item.label}</span>
    </button>
  )
}

function riskBadge(level) {
  return (
    {
      LOW: 'border-emerald-800 bg-emerald-950/30 text-emerald-300',
      MEDIUM: 'border-amber-800 bg-amber-950/30 text-amber-300',
      HIGH: 'border-red-800 bg-red-950/30 text-red-300',
      CRITICAL: 'border-red-800 bg-red-950/30 text-red-300',
    }[level] || 'border-slate-700 bg-slate-950 text-slate-400'
  )
}

function riskTone(level) {
  return (
    {
      LOW: 'green',
      MEDIUM: 'amber',
      HIGH: 'red',
      CRITICAL: 'red',
    }[level] || 'slate'
  )
}

export default App
