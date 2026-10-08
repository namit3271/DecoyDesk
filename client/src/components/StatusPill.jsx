function StatusPill({ label, value, tone = 'slate' }) {
  const tones = {
    green: 'border-emerald-800 bg-emerald-950/40 text-emerald-300',
    red: 'border-red-800 bg-red-950/40 text-red-300',
    amber: 'border-amber-800 bg-amber-950/40 text-amber-300',
    blue: 'border-blue-800 bg-blue-950/40 text-blue-300',
    purple: 'border-purple-800 bg-purple-950/40 text-purple-300',
    slate: 'border-slate-700 bg-slate-950 text-slate-300',
  }

  return (
    <span
      className={`rounded-full border px-3 py-1.5 ${tones[tone] || tones.slate}`}
    >
      <span className="text-slate-500">{label}: </span>
      <span className="font-semibold">{value}</span>
    </span>
  )
}

export default StatusPill
