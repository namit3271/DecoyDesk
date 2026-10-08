function GuidePanel({ role }) {
  const isUser = role === 'USER'
  const isAdmin = role === 'ADMIN'

  const flow = [
    [
      '01',
      'Authentication',
      'Verify supplied credentials and create a unique session.',
    ],
    ['02', 'Initial Risk', 'Score contextual signals before workspace access.'],
    [
      '03',
      'Workspace',
      'Provide a normal synthetic workspace for the session.',
    ],
    [
      '04',
      'Event Collection',
      'Record relevant actions as structured security events.',
    ],
    ['05', 'Detection', 'Match suspicious patterns and create findings.'],
    ['06', 'Risk Engine', 'Update session risk from meaningful evidence.'],
    ['07', 'Policy', 'Choose NORMAL, MONITORED or DECEPTION response.'],
    [
      '08',
      'Analysis',
      'Expose alerts, replay, investigation, reporting and mapping.',
    ],
  ]

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-cyan-900/40 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.14),transparent_34%),linear-gradient(135deg,#07121e,#070b16)] p-7 shadow-2xl">
        <p className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300">
          DecoyDesk learning center
        </p>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-white">
          Understand the system while you operate it.
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
          {isUser
            ? 'This view explains what your session is doing and why your workspace can change.'
            : isAdmin
              ? 'This view connects the live platform controls to the detection, risk and deception architecture.'
              : 'This view connects SOC monitoring to the detection, risk and deception architecture.'}
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-4">
        {[
          ['Role', role, 'Permissions are enforced separately from risk.'],
          ['LOW', '< 30', 'Standard synthetic workspace.'],
          ['MEDIUM', '30–59', 'Enhanced monitoring may apply.'],
          ['HIGH / CRITICAL', '60–100', 'Controlled deception response.'],
        ].map(([title, value, text]) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">
              {title}
            </p>
            <p className="mt-2 text-xl font-black text-white">{value}</p>
            <p className="mt-2 text-xs leading-5 text-slate-500">{text}</p>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl">
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-400">
          Architecture
        </p>
        <h2 className="mt-2 text-xl font-black text-white">
          Complete defensive loop
        </h2>
        <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {flow.map(([number, title, text]) => (
            <article
              key={number}
              className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
            >
              <div className="flex items-center gap-3">
                <span className="text-xs font-black text-cyan-400">
                  {number}
                </span>
                <h3 className="text-sm font-bold text-white">{title}</h3>
              </div>
              <p className="mt-3 text-xs leading-5 text-slate-500">{text}</p>
            </article>
          ))}
        </div>
        <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-center text-sm font-bold text-slate-300">
          User Activity → Event Collection → Detection → Risk → Policy →
          Workspace Response → Monitoring
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-800 bg-slate-900/75 p-6">
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-300">
            Design rules
          </p>
          <div className="mt-4 space-y-3 text-sm text-slate-300">
            <Rule text="A valid password proves supplied credentials are valid; it does not prove the session is legitimate." />
            <Rule text="One unusual event is not automatically proof of an attacker." />
            <Rule text="Detection identifies suspicious evidence; risk accumulates that evidence at session level." />
            <Rule text="Role never changes because risk changes." />
          </div>
        </section>

        <section className="rounded-3xl border border-emerald-900/50 bg-emerald-950/10 p-6">
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">
            Safety boundary
          </p>
          <h2 className="mt-2 text-xl font-black text-white">
            Simulation only
          </h2>
          <p className="mt-4 text-sm leading-7 text-slate-300">
            DecoyDesk uses synthetic accounts, synthetic documents, synthetic
            security evidence and controlled simulations. It does not perform
            real exploitation, credential harvesting, malware execution or
            operating-system filesystem deception.
          </p>
        </section>
      </section>
    </div>
  )
}

function Rule({ text }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
      {text}
    </div>
  )
}

export default GuidePanel
