import UserWorkspace from './UserWorkspace'

function UserPortal({ workspace, username, onRefresh, onLogout, loading }) {
  return (
    <div className="min-h-screen bg-[#f4f7fb]">
      {loading && (
        <div className="fixed inset-x-0 top-0 z-[60] h-1 bg-slate-200">
          <div className="h-full w-1/3 animate-pulse bg-cyan-500" />
        </div>
      )}

      <UserWorkspace
        workspace={workspace}
        username={username}
        onRefresh={onRefresh}
        onLogout={onLogout}
      />
    </div>
  )
}

export default UserPortal
