function DecoyPortal({
  username,
  password,
  busy,
  message,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}) {
  return (
    <section className="overflow-hidden rounded-3xl border border-red-900/60 bg-[radial-gradient(circle_at_top_right,rgba(239,68,68,0.12),transparent_34%),linear-gradient(135deg,#1a0d11,#0a0d15)] p-7 shadow-2xl">
      <div className="grid gap-8 lg:grid-cols-[1fr_420px] lg:items-center">
        <div>
          <span className="rounded-full border border-red-800 bg-red-950/30 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-red-300">
            Controlled deception
          </span>
          <h2 className="mt-4 text-2xl font-black text-white sm:text-3xl">
            Internal Access Gateway
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
            This synthetic portal is designed to look like a protected internal
            service. Interaction is observed as security evidence, while entered
            values stay in the browser and are discarded.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <SafetyPoint title="Synthetic" text="No real account" />
            <SafetyPoint title="Observed" text="Interaction is logged" />
            <SafetyPoint title="Discarded" text="Inputs are not stored" />
          </div>
        </div>

        <form
          onSubmit={onSubmit}
          className="rounded-3xl border border-slate-700 bg-slate-950/90 p-6 shadow-2xl"
        >
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500 font-black text-slate-950">
              !
            </div>
            <div>
              <p className="text-sm font-black text-white">Secure Gateway</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-slate-600">
                Simulation endpoint
              </p>
            </div>
          </div>

          <label className="mt-5 block text-xs font-bold text-slate-400">
            Username
            <input
              value={username}
              onChange={(event) => onUsernameChange(event.target.value)}
              placeholder="synthetic-user"
              autoComplete="off"
              className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-red-700"
            />
          </label>

          <label className="mt-4 block text-xs font-bold text-slate-400">
            Password
            <input
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              type="password"
              placeholder="••••••••"
              autoComplete="new-password"
              className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-red-700"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="mt-5 w-full rounded-xl bg-red-500 px-4 py-3 text-sm font-black text-white hover:bg-red-400 disabled:opacity-60"
          >
            {busy ? 'Recording…' : 'Continue'}
          </button>

          {message && (
            <div className="mt-4 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-3 text-xs leading-5 text-red-200">
              {message}
            </div>
          )}
        </form>
      </div>
    </section>
  )
}

function SafetyPoint({ title, text }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-red-300">
        {title}
      </p>
      <p className="mt-1 text-xs text-slate-500">{text}</p>
    </div>
  )
}

export default DecoyPortal
