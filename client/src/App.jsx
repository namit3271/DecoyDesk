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
const SecurityInvestigation = lazy(() => import('./components/SecurityInvestigation'))
const UserPortal = lazy(() => import('./components/UserPortal'))
import StatusPill from './components/StatusPill'
import api from './services/api'

const ROLE_META = {
  USER: {
    label: 'Workspace User',
    description: 'Secure personal workspace',
    accent: 'cyan',
  },
  ADMIN: {
    label: 'Security Administrator',
    description: 'Governance, detection & investigation console',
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
  const [adminTheme, setAdminTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('decoydesk_admin_theme')
      return saved === 'light' || saved === 'dark'
        ? saved
        : localStorage.getItem('decoydesk_user_theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [loginStage, setLoginStage] = useState('password')
  const [mfaChallengeToken, setMfaChallengeToken] = useState('')
  const [mfaSetupKey, setMfaSetupKey] = useState('')
  const [mfaSecret, setMfaSecret] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaBusy, setMfaBusy] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem('decoydesk_admin_theme', adminTheme)
    } catch {
      // Theme still applies for this session if storage is unavailable.
    }
  }, [adminTheme])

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
      if (!activeSessionId || !role) return

      setDataLoading(true)

      try {
        await api.post('/api/workspace/open')

        const workspaceResponse = await api.get('/api/workspace')
        setWorkspace(workspaceResponse.data)

        if (role === 'USER') {
          setDashboardData(null)
          return
        }

        const dashboardResponse = await api.get('/api/dashboard')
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
    [clearSession, role]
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

        try {
          const sessionResponse = await api.get('/api/auth/me')
          setCurrentUser(sessionResponse.data.user)
          setCurrentSession(sessionResponse.data.session)
        } catch (error) {
          // A stale session is not the same as an unavailable backend.
          clearSession()
          setLoginMessageType('error')
          setLoginMessage(
            error.response?.data?.message || 'Previous session expired. Sign in again.'
          )
        }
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

  const finishAuthentication = (data) => {
    sessionStorage.setItem('decoydesk_token', data.token)
    setCurrentUser(data.user)
    setCurrentSession(data.session)
    setLoginMessageType('success')
    setLoginMessage(
      data.user.role === 'USER'
        ? 'Welcome back.'
        : 'Administrator console authenticated.'
    )
    setPassword('')
    setMfaSetupKey('')
    setMfaSecret('')
    setMfaCode('')
    setMfaChallengeToken('')
    setLoginStage('password')
    setActiveView('overview')
  }

  const handleBeginMfaSetup = async (event) => {
    event.preventDefault()
    setMfaBusy(true)
    setLoginMessage('')
    try {
      const response = await api.post('/api/auth/admin-mfa/setup', {
        username,
        password,
        setupKey: mfaSetupKey,
      })
      setMfaSecret(response.data.secret)
      setLoginStage('enroll')
      setMfaCode('')
      setLoginMessageType('success')
      setLoginMessage('Authenticator setup started. Add the account to Microsoft Authenticator, then enter the app-generated code.')
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(error.response?.data?.message || 'Unable to start authenticator setup.')
    } finally {
      setMfaBusy(false)
    }
  }

  const handleConfirmMfaSetup = async (event) => {
    event.preventDefault()
    if (!/^\d{6}$/.test(mfaCode)) {
      setLoginMessageType('error')
      setLoginMessage('Enter the current six-digit code from Microsoft Authenticator.')
      return
    }
    setMfaBusy(true)
    setLoginMessage('')
    try {
      const response = await api.post('/api/auth/admin-mfa/confirm-setup', {
        username,
        password,
        setupKey: mfaSetupKey,
        code: mfaCode,
      })
      finishAuthentication(response.data)
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(error.response?.data?.message || 'Unable to verify authenticator setup.')
    } finally {
      setMfaBusy(false)
    }
  }

  const handleVerifyMfaLogin = async (event) => {
    event.preventDefault()
    if (!/^\d{6}$/.test(mfaCode)) {
      setLoginMessageType('error')
      setLoginMessage('Enter the current six-digit code from Microsoft Authenticator.')
      return
    }
    setMfaBusy(true)
    setLoginMessage('')
    try {
      const response = await api.post('/api/auth/admin-mfa/verify-login', {
        challengeToken: mfaChallengeToken,
        code: mfaCode,
      })
      finishAuthentication(response.data)
    } catch (error) {
      setLoginMessageType('error')
      setLoginMessage(error.response?.data?.message || 'Unable to verify authenticator code.')
    } finally {
      setMfaBusy(false)
    }
  }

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

      if (response.data.mfaSetupRequired) {
        setLoginStage('setup')
        setLoginMessageType('success')
        setLoginMessage('Password verified. Administrator access stays blocked until you complete authenticator setup.')
        return
      }

      if (response.data.mfaRequired) {
        setMfaChallengeToken(response.data.challengeToken)
        setMfaCode('')
        setPassword('')
        setLoginStage('challenge')
        setLoginMessageType('success')
        setLoginMessage('Password verified. Enter the current code from Microsoft Authenticator to finish signing in.')
        return
      }

      finishAuthentication(response.data)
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
      return [{ id: 'workspace', label: 'My Workspace', icon: '▦' }]
    }

    return [
      { id: 'overview', label: 'Command Center', icon: '⌂' },
      { id: 'sessions', label: 'Session Monitor', icon: '◉' },
      { id: 'investigation', label: 'Security Investigation', icon: '⌕' },
      { id: 'workspace', label: 'Workspace', icon: '▦' },
      { id: 'security', label: 'Security Center', icon: '◈' },
      { id: 'replay', label: 'Attack Replay', icon: '▶' },
      { id: 'mitre', label: 'MITRE Mapping', icon: '◎' },
      { id: 'admin', label: 'Administration', icon: '⚙' },
    ]
  }, [role])

  if (!currentUser || !currentSession || (!dashboardData && role !== 'USER')) {
    return (
      <LoginScreen
        username={username}
        password={password}
        showPassword={showPassword}
        isLoggingIn={isLoggingIn}
        backendStatus={backendStatus}
        message={loginMessage}
        messageType={loginMessageType}
        mfaStage={loginStage}
        setupKey={mfaSetupKey}
        secret={mfaSecret}
        code={mfaCode}
        mfaBusy={mfaBusy}
        onSetupKeyChange={setMfaSetupKey}
        onCodeChange={setMfaCode}
        onStartMfaSetup={handleBeginMfaSetup}
        onConfirmMfaSetup={handleConfirmMfaSetup}
        onVerifyMfa={handleVerifyMfaLogin}
        onBackToLogin={() => {
          setLoginStage('password')
          setMfaSetupKey('')
          setMfaSecret('')
          setMfaCode('')
          setMfaChallengeToken('')
          setLoginMessage('')
        }}
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
        onTogglePassword={() => setShowPassword((value) => !value)}
        onSubmit={handleLogin}
      />
    )
  }

  if (role === 'USER') {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#f4f7fb]">
            <div className="text-center">
              <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-300 border-t-cyan-500" />
              <p className="mt-4 text-sm font-bold text-slate-700">
                Loading workspace…
              </p>
            </div>
          </div>
        }
      >
        <UserPortal
          workspace={workspace}
          username={currentUser.username}
          loading={dataLoading}
          onRefresh={() => loadSessionData(sessionId)}
          onLogout={handleLogout}
        />
      </Suspense>
    )
  }

  return (
    <div data-admin-theme={role === 'ADMIN' ? adminTheme : undefined} className={`admin-shell min-h-screen ${role === 'ADMIN' && adminTheme === 'light' ? 'bg-[#f3f6fb] text-slate-900' : 'bg-[#050816] text-white'}`}>
      <aside className={`fixed inset-y-0 left-0 hidden w-72 overflow-hidden border-r p-5 lg:flex lg:flex-col ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-white' : 'border-slate-800/90 bg-slate-950/95'}`}>
        <div className="flex items-center gap-3">
          <div className="brand-mark flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black shadow-lg">D</div>
          <div>
            <p className={`text-lg font-black tracking-[0.14em] ${role === 'ADMIN' && adminTheme === 'light' ? 'text-slate-900' : 'text-white'}`}>DECOYDESK</p>
            <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">Cyber Deception Lab</p>
          </div>
        </div>

        <div className={`mt-8 rounded-2xl border p-4 ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-slate-50' : 'border-slate-800 bg-slate-900/80'}`}>
          <p className="text-[10px] uppercase tracking-[0.2em] text-slate-600">
            Signed in as
          </p>
          <p className={`mt-2 truncate font-semibold ${role === 'ADMIN' && adminTheme === 'light' ? 'text-slate-900' : 'text-white'}`}>
            {currentUser.username}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${role === 'ADMIN' && adminTheme === 'light' ? 'border-cyan-700 bg-cyan-50 text-cyan-900' : 'border-cyan-800 bg-cyan-950/30 text-cyan-300'}`}>
              {currentUser.role}
            </span>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${role === 'ADMIN' && adminTheme === 'light' ? (currentSession.riskLevel === 'LOW' ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-amber-700 bg-amber-50 text-amber-900') : riskBadge(currentSession.riskLevel)}`}
            >
              {currentSession.riskLevel}
            </span>
          </div>
        </div>

        <nav className="mt-8 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {navigation.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              active={activeView === item.id}
              onClick={() => setActiveView(item.id)}
              lightMode={role === 'ADMIN' && adminTheme === 'light'}
            />
          ))}
        </nav>

        <div className={`mt-3 shrink-0 border-t pt-3 ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-white' : 'border-slate-800 bg-slate-950'}`}>
          {role !== 'USER' && (
            <div className={`mb-3 rounded-xl border px-3 py-2 ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-slate-50' : 'border-slate-800 bg-slate-900/60'}`}>
              <div className="flex items-center justify-between gap-2">
                <p className={`text-[10px] uppercase tracking-[0.16em] ${role === 'ADMIN' && adminTheme === 'light' ? 'text-slate-600' : 'text-slate-600'}`}>
                  Current session
                </p>
                <p className={`truncate text-[10px] ${role === 'ADMIN' && adminTheme === 'light' ? 'text-slate-600' : 'text-slate-500'}`} title={sessionId}>
                  {String(sessionId || '').slice(0, 8)}…
                </p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all"
                  style={{
                    width: Math.min(currentSession.riskScore || 0, 100) + '%',
                  }}
                />
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition ${role === 'ADMIN' && adminTheme === 'light' ? 'border-red-300 bg-red-50 text-red-800 hover:border-red-400 hover:bg-red-100' : 'border-red-900/70 bg-red-950/30 text-red-200 hover:border-red-700 hover:bg-red-950/70'}`}
          >
            <span aria-hidden="true">↪</span>
            Logout · End session
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-72">
        <header className={`sticky top-0 z-30 border-b px-4 py-3 backdrop-blur-xl sm:px-6 ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-white/95' : 'border-slate-800/80 bg-[#050816]/95'}`}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                {roleMeta?.description}
              </p>
              <h1 className={`mt-1 truncate text-lg font-bold sm:text-xl ${role === 'ADMIN' && adminTheme === 'light' ? 'text-slate-900' : 'text-white'}`}>
                {navigation.find((item) => item.id === activeView)?.label ||
                  'Dashboard'}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden md:flex items-center gap-2">
                <StatusPill
                  label="API"
                  value={backendStatus}
                  tone={backendStatus === 'online' ? 'green' : 'red'}
                />
                {role === 'ADMIN' && (
                  <StatusPill
                    label="Service"
                    value="Protected"
                    tone="orange"
                  />
                )}
              </div>
              {role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => setAdminTheme((current) => current === 'dark' ? 'light' : 'dark')}
                  aria-label={'Switch to ' + (adminTheme === 'dark' ? 'light' : 'dark') + ' mode'}
                  title={'Switch to ' + (adminTheme === 'dark' ? 'light' : 'dark') + ' mode'}
                  className={'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ' + (adminTheme === 'dark' ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100')}
                >
                  <span aria-hidden="true">{adminTheme === 'dark' ? '☀' : '☾'}</span>
                  <span>{adminTheme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className={
                  'inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold shadow-lg transition ' +
                  (role === 'ADMIN' && adminTheme === 'light'
                    ? 'border-orange-800 bg-orange-600 text-white hover:bg-orange-700'
                    : role === 'ADMIN'
                      ? 'border-orange-800 bg-orange-950 text-orange-200 hover:bg-orange-900'
                      : 'border-emerald-800 bg-emerald-950 text-emerald-200 hover:bg-emerald-900')
                }
              >
                <span aria-hidden="true">↗</span>
                Logout
              </button>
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
                lightMode={role === 'ADMIN' && adminTheme === 'light'}
              />
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-semibold ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-white text-slate-700' : 'border-slate-800 text-slate-400'}`}
            >
              Exit
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] p-4 sm:p-6 xl:p-8">
          {dataLoading && (
            <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${role === 'ADMIN' && adminTheme === 'light' ? 'border-cyan-200 bg-cyan-50 text-cyan-900' : 'border-cyan-900/40 bg-cyan-950/20 text-cyan-300'}`}>
              Updating live security state...
            </div>
          )}

          <Suspense
            fallback={
              <div className={`flex min-h-[360px] items-center justify-center rounded-3xl border p-8 ${role === 'ADMIN' && adminTheme === 'light' ? 'border-slate-300 bg-white' : 'border-slate-800 bg-slate-900/70'}`}>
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

            {activeView === 'investigation' && role === 'ADMIN' && (
              <SecurityInvestigation />
            )}

            {activeView === 'admin' && role === 'ADMIN' && (
              <AdminConsole currentUser={currentUser} />
            )}


          </Suspense>

          {loginMessage && (
            <div
              className={`mt-6 rounded-xl border px-4 py-3 text-sm ${
                role === 'ADMIN' && adminTheme === 'light'
                  ? loginMessageType === 'success'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-red-300 bg-red-50 text-red-900'
                  : loginMessageType === 'success'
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
  mfaStage,
  setupKey,
  secret,
  code,
  mfaBusy,
  onSetupKeyChange,
  onCodeChange,
  onStartMfaSetup,
  onConfirmMfaSetup,
  onVerifyMfa,
  onBackToLogin,
  onUsernameChange,
  onPasswordChange,
  onTogglePassword,
  onSubmit,
}) {
  return (
    <main className="login-screen min-h-screen overflow-hidden text-white">
      <div className="login-grid-overlay absolute inset-0" />

      <div className="login-layout relative mx-auto flex min-h-screen max-w-6xl items-center justify-center p-5">
        <section className="login-card grid w-full overflow-hidden rounded-[24px] border shadow-2xl lg:grid-cols-[1.05fr_0.95fr]">
          <div className="login-story-panel hidden border-r p-10 lg:block xl:p-14">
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

          <div className="login-form-panel p-6 sm:p-10">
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
                One authentication gateway. Your authorised workspace is selected after sign-in.
              </p>
              <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-700">
                Authentication → Role-based console
              </p>
            </div>

            <form
              onSubmit={mfaStage === 'password' ? onSubmit : mfaStage === 'setup' ? onStartMfaSetup : mfaStage === 'enroll' ? onConfirmMfaSetup : onVerifyMfa}
              className="mt-8 space-y-5"
            >
              {mfaStage === 'password' && (
                <>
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
                </>
              )}

              {mfaStage === 'setup' && (
                <>
                  <div className="rounded-2xl border border-orange-800/70 bg-orange-950/25 p-4">
                    <p className="text-sm font-black text-orange-200">Administrator setup required</p>
                    <p className="mt-2 text-xs leading-5 text-slate-400">
                      Password alone cannot open an administrator session. Enter the local administrator bootstrap key stored in D:\DecoyDesk\server\.env.
                    </p>
                  </div>
                  <label className="block text-sm font-semibold text-slate-300">
                    Local administrator setup key
                    <input
                      type="password"
                      value={setupKey}
                      onChange={(event) => onSetupKeyChange(event.target.value)}
                      autoComplete="off"
                      required
                      className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-orange-700"
                      placeholder="Enter setup key from this device"
                    />
                  </label>
                  <button type="submit" disabled={mfaBusy || backendStatus === 'offline'} className="w-full rounded-xl bg-orange-500 px-4 py-3.5 text-sm font-black text-slate-950 transition hover:bg-orange-400 disabled:opacity-50">
                    {mfaBusy ? 'Preparing authenticator…' : 'Set up Microsoft Authenticator'}
                  </button>
                </>
              )}

              {mfaStage === 'enroll' && (
                <>
                  <div className="rounded-2xl border border-orange-800/70 bg-orange-950/25 p-4">
                    <p className="text-sm font-black text-orange-200">Connect your authenticator</p>
                    <p className="mt-2 text-xs leading-5 text-slate-400">
                      In Microsoft Authenticator, select Add account → Other account → Enter code manually. Use your DecoyDesk username and the setup key below.
                    </p>
                    <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Secret key · shown only during setup</p>
                    <code className="mt-2 block select-all break-all rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm tracking-wider text-emerald-300">{secret}</code>
                    <p className="mt-3 text-xs leading-5 text-slate-400">
                      The six-digit code is generated inside your authenticator app; DecoyDesk does not display or send that code.
                    </p>
                  </div>
                  <label className="block text-sm font-semibold text-slate-300">
                    Six-digit authenticator code
                    <input
                      type="text"
                      value={code}
                      onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-center font-mono text-xl tracking-[0.45em] text-white outline-none focus:border-cyan-700"
                      placeholder="000000"
                    />
                  </label>
                  <button type="submit" disabled={mfaBusy} className="w-full rounded-xl bg-cyan-500 px-4 py-3.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50">
                    {mfaBusy ? 'Verifying…' : 'Verify and enable MFA'}
                  </button>
                </>
              )}

              {mfaStage === 'challenge' && (
                <>
                  <div className="rounded-2xl border border-cyan-900/70 bg-cyan-950/25 p-4">
                    <p className="text-sm font-black text-cyan-200">Two-step verification</p>
                    <p className="mt-2 text-xs leading-5 text-slate-400">
                      Enter the current six-digit code from Microsoft Authenticator. This challenge expires after five minutes and can be used only once.
                    </p>
                  </div>
                  <label className="block text-sm font-semibold text-slate-300">
                    Six-digit authenticator code
                    <input
                      type="text"
                      value={code}
                      onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-center font-mono text-xl tracking-[0.45em] text-white outline-none focus:border-cyan-700"
                      placeholder="000000"
                    />
                  </label>
                  <button type="submit" disabled={mfaBusy} className="w-full rounded-xl bg-cyan-500 px-4 py-3.5 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50">
                    {mfaBusy ? 'Verifying…' : 'Verify and sign in'}
                  </button>
                </>
              )}

              {mfaStage !== 'password' && (
                <button type="button" onClick={onBackToLogin} className="w-full rounded-xl border border-slate-800 px-4 py-3 text-sm font-bold text-slate-400 transition hover:bg-slate-900 hover:text-slate-200">
                  Back to sign-in
                </button>
              )}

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
        <div className="brand-mark flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black shadow-lg">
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

function NavItem({ item, active, onClick, compact = false, lightMode = false }) {
  const lightClass = active
    ? 'border-cyan-700 bg-cyan-50 text-cyan-900 shadow-sm'
    : 'border-transparent text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950'
  const darkClass = active
    ? 'border-cyan-800 bg-cyan-950/40 text-cyan-200 shadow-lg shadow-cyan-950/20'
    : 'border-transparent text-slate-500 hover:border-slate-800 hover:bg-slate-900 hover:text-slate-200'

  return (
    <button
      type="button"
      data-nav={item.id}
      aria-current={active ? 'page' : undefined}
      title={item.label}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition ${lightMode ? lightClass : darkClass} ${compact ? 'min-w-max' : 'w-full'}`}
    >
      <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs ${lightMode ? 'bg-slate-100 text-slate-700' : 'bg-slate-950 text-xs'}`}>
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

export default App
