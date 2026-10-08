import UserDashboard from './UserDashboard'
import AnalystDashboard from './AnalystDashboard'
import AdminDashboard from './AdminDashboard'

function Dashboard({
  data,
  workspace,
  role,
  sessionId,
  onRefresh,
  onLogout,
  onNavigate,
  onSelectSession,
}) {
  if (role === 'USER') {
    return (
      <UserDashboard
        data={data}
        workspace={workspace}
        onRefresh={onRefresh}
        onLogout={onLogout}
        onNavigate={onNavigate}
      />
    )
  }

  if (role === 'ANALYST') {
    return (
      <AnalystDashboard
        data={data}
        sessionId={sessionId}
        onRefresh={onRefresh}
        onNavigate={onNavigate}
        onSelectSession={onSelectSession}
      />
    )
  }

  return (
    <AdminDashboard
      data={data}
      sessionId={sessionId}
      onRefresh={onRefresh}
      onNavigate={onNavigate}
    />
  )
}

export default Dashboard
