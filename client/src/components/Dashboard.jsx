import AdminDashboard from './AdminDashboard'

function Dashboard({ data, role, sessionId, onRefresh, onNavigate }) {
  if (role === 'ADMIN') {
    return (
      <AdminDashboard
        data={data}
        sessionId={sessionId}
        onRefresh={onRefresh}
        onNavigate={onNavigate}
      />
    )
  }

  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-800 bg-red-950/40 p-6 text-sm font-semibold text-red-200"
    >
      This dashboard is available to administrators. Open your personal workspace instead.
    </div>
  )
}

export default Dashboard
