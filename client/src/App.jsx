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
        `Authenticated as ${response.data.user.role}. Risk: ${response.data.session.riskLevel}. Mode: ${response.data.session.mode}.`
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
      // The local token is cleared even when the server is unavailable.
    } finally {
      sessionStorage.removeItem('decoydesk_token')
      setCurrentUser(null)
      setCurrentSession(null)
      setLoginMessageType('success')
      setLoginMessage('Session ended')
    }
  }

  return (
    <section className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <div className="mx-auto flex min-h-[80vh] max-w-5xl flex-col items-center justify-center">
        <div className="mb-8 text-center">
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
        </div>

        {currentUser && currentSession ? (
          <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-slate-400">Authenticated user</p>
                <h2 className="mt-1 text-2xl font-semibold">
                  {currentUser.username}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 px-4 py-2 font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                Logout
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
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
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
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
