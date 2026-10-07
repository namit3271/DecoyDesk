import { useEffect, useState } from 'react'
import api from './services/api'
function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginMessage, setLoginMessage] = useState('')
  const [loginMessageType, setLoginMessageType] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [backendStatus, setBackendStatus] = useState('checking')

  useEffect(() => {
  const checkBackend = async () => {
    try {
      const response = await api.get('/api/health')

      if (response.data.status === 'ok') {
        setBackendStatus('online')
      } else {
        setBackendStatus('error')
      }
    } catch {
      setBackendStatus('offline')
    }
  }

  checkBackend()
}, [])

  const handleLogin = (event) => {
  event.preventDefault()
  setLoginMessage('')
  setLoginMessageType('')


  if (!username || !password) {
    setLoginMessageType('error')
    setLoginMessage('Username and password are required')
    return
  }
  setLoginMessageType('success')
  setLoginMessage('Login details accepted')
}
  return (
    <>
      <section className="min-h-screen flex flex-col items-center justify-center gap-6 px-4 bg-slate-950">
      <div>
      <h1 className="text-4xl font-bold tracking-wide text-white">DECOYDESK</h1>
      <p className="mt-2 text-slate-400">Interactive Cyber-Deception And Attack Analysis</p>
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
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <h2 className="text-2xl font-semibold text-white">Secure Login</h2>
      <div className="mt-6">
      <form onSubmit={handleLogin}>
      <label className="mb-2 block text-sm font-medium text-slate-300">
       Username
      </label>

      <input
      type="text"
      value={username}
      onChange={(event) => setUsername(event.target.value)}
      placeholder="Enter your username"
     
      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none"/>

      
      <label className="mb-2 mt-4 block text-sm font-medium text-slate-300">
      Password
      </label>

      <input
      type={showPassword ? 'text' : 'password'}
      value={password}
      onChange={(event) => setPassword(event.target.value)}
      placeholder="Enter your password"
     
     className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none"
      />
      <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      >
      {showPassword ? 'Hide' : 'Show'}
      </button>

      <button
      type="submit"
     
      className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white transition hover:bg-blue-700"
      >
      Login
      </button>
      {loginMessage && (
      <p className={`mt-3 text-sm ${
             loginMessageType === 'success' ? 'text-green-400' : 'text-red-400'
            }`}>

      {loginMessage}
      </p>
       )}
      </form>
      </div>
      </div>
      
      </section>

     

      

      
    </>
  )
}

export default App
