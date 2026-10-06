import { useState } from 'react'
function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginMessage, setLoginMessage] = useState('')

  const handleLogin = () => {
  setLoginMessage('')

  if (!username || !password) {
    setLoginMessage('Username and password are required')
    return
  }
  setLoginMessage('Login details accepted')
}
  return (
    <>
      <section className="min-h-screen flex flex-col items-center justify-center gap-6 px-4 bg-slate-950">
      <div>
      <h1 className="text-4xl font-bold tracking-wide text-white">DECOYDESK</h1>
      <p className="mt-2 text-slate-400">Interactive Cyber-Deception And Attack Analysis</p>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl"></div>
      <h2 className="text-2xl font-semibold text-white">Secure Login</h2>
      <div className="mt-6">
      <label className="mb-2 block text-sm font-medium text-slate-300">
       Username
      </label>

      <input
      type="text"
      value={username}
      onChange={(event) => setUsername(event.target.value)}
      placeholder="Enter your username"
      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none"/>

      <input
      type="password"
      value={password}
      onChange={(event) => setPassword(event.target.value)}
      placeholder="Enter your password"
      className="..."
      />

      <button
      type="button"
      onClick={handleLogin}
      className="..."
      >
      Login
      </button>
      {loginMessage && (
      <p className="mt-3 text-sm text-red-400">
      {loginMessage}
      </p>
       )}
      
      
      </div>
      </section>

     

      

      
    </>
  )
}

export default App
