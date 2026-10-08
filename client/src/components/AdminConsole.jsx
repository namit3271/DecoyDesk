import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { EmptyState, SectionCard } from './DashboardPrimitives'

function AdminConsole({ currentUser }) {
  const [users, setUsers] = useState([])
  const [rules, setRules] = useState([])
  const [policies, setPolicies] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [ruleName, setRuleName] = useState('')
  const [ruleDescription, setRuleDescription] = useState('')
  const [assets, setAssets] = useState([])
  const [assetName, setAssetName] = useState('')
  const [assetType, setAssetType] = useState('TEXT')
  const [assetSensitivity, setAssetSensitivity] = useState('MEDIUM')
  const [assetWorkspace, setAssetWorkspace] = useState('DECOY')
  const [newUsername, setNewUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('USER')
  const [message, setMessage] = useState('')
  const [busyKey, setBusyKey] = useState('')

  const load = useCallback(async () => {
    setMessage('')

    try {
      const [
        usersResponse,
        rulesResponse,
        policiesResponse,
        assetsResponse,
        auditResponse,
      ] = await Promise.all([
        api.get('/api/admin/users'),
        api.get('/api/admin/detection-rules'),
        api.get('/api/admin/policies'),
        api.get('/api/admin/assets'),
        api.get('/api/admin/audit-logs?limit=40'),
      ])

      setUsers(usersResponse.data.users)
      setRules(rulesResponse.data.rules)
      setPolicies(policiesResponse.data.policies)
      setAssets(assetsResponse.data.assets)
      setAuditLogs(auditResponse.data.logs)
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to load administration data'
      )
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      load()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [load])

  const createUser = async (event) => {
    event.preventDefault()
    setBusyKey('create-user')

    try {
      const response = await api.post('/api/admin/users', {
        username: newUsername,
        password: newPassword,
        role: newRole,
      })

      setUsers((previous) => [response.data.user, ...previous])
      setNewUsername('')
      setNewPassword('')
      setNewRole('USER')
      setMessage('User created successfully and the action was audited.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to create user')
    } finally {
      setBusyKey('')
    }
  }

  const toggleUser = async (user) => {
    setBusyKey('user-' + user.id)

    try {
      const response = await api.patch(
        '/api/admin/users/' + user.id + '/status',
        {
          isActive: user.is_active !== 1,
        }
      )

      setUsers((previous) =>
        previous.map((item) =>
          item.id === user.id ? response.data.user : item
        )
      )
      setMessage(
        response.data.user.is_active === 1
          ? 'User activated successfully.'
          : 'User deactivated. Any active session will be rejected on its next request.'
      )
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to change user status'
      )
    } finally {
      setBusyKey('')
    }
  }

  const changeRole = async (user, role) => {
    if (role === user.role) return

    setBusyKey('role-' + user.id)

    try {
      const response = await api.patch(
        '/api/admin/users/' + user.id + '/role',
        {
          role,
        }
      )

      setUsers((previous) =>
        previous.map((item) =>
          item.id === user.id ? response.data.user : item
        )
      )
      setMessage('Role updated. Active sessions now use the new role.')
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to change role')
    } finally {
      setBusyKey('')
    }
  }

  const toggleRule = async (rule) => {
    setBusyKey('rule-' + rule.id)

    try {
      const response = await api.patch(
        '/api/admin/detection-rules/' + rule.id + '/status',
        { isEnabled: rule.is_enabled !== 1 }
      )

      setRules((previous) =>
        previous.map((item) =>
          item.id === rule.id ? response.data.rule : item
        )
      )
      setMessage(
        response.data.rule.is_enabled === 1
          ? 'Detection rule enabled.'
          : 'Detection rule disabled.'
      )
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to change detection rule'
      )
    } finally {
      setBusyKey('')
    }
  }

  const createRule = async (event) => {
    event.preventDefault()
    setBusyKey('create-rule')

    try {
      await api.post('/api/admin/detection-rules', {
        name: ruleName,
        description: ruleDescription,
        eventType: 'ASSET_VIEW',
        threshold: 3,
        windowSeconds: 60,
        riskImpact: 10,
        workspaceType: null,
      })

      setRuleName('')
      setRuleDescription('')
      setMessage('Detection rule created successfully.')
      await load()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to create detection rule'
      )
    } finally {
      setBusyKey('')
    }
  }

  const createAsset = async (event) => {
    event.preventDefault()
    setBusyKey('create-asset')

    try {
      const response = await api.post('/api/admin/assets', {
        name: assetName,
        type: assetType,
        sensitivity: assetSensitivity,
        workspaceType: assetWorkspace,
      })

      setAssets((previous) => [response.data.asset, ...previous])
      setAssetName('')
      setMessage('Synthetic asset created and added to the audit trail.')
      await load()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to create synthetic asset'
      )
    } finally {
      setBusyKey('')
    }
  }

  const toggleAsset = async (asset) => {
    setBusyKey('asset-' + asset.id)

    try {
      const response = await api.patch(
        '/api/admin/assets/' + asset.id + '/status',
        { isActive: asset.is_active !== 1 }
      )

      setAssets((previous) =>
        previous.map((item) =>
          item.id === asset.id ? response.data.asset : item
        )
      )
      setMessage(
        response.data.asset.is_active === 1
          ? 'Synthetic asset enabled.'
          : 'Synthetic asset disabled.'
      )
      await load()
    } catch (error) {
      setMessage(
        error.response?.data?.message || 'Unable to change asset status'
      )
    } finally {
      setBusyKey('')
    }
  }

  const togglePolicy = async (policy) => {
    setBusyKey('policy-' + policy.id)

    try {
      const response = await api.patch(
        '/api/admin/policies/' + policy.id + '/status',
        { isEnabled: policy.is_enabled !== 1 }
      )

      setPolicies((previous) =>
        previous.map((item) =>
          item.id === policy.id ? response.data.policy : item
        )
      )
      setMessage(
        response.data.policy.is_enabled === 1
          ? 'Policy enabled.'
          : 'Policy disabled.'
      )
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to change policy')
    } finally {
      setBusyKey('')
    }
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-orange-900/50 bg-[radial-gradient(circle_at_top_right,rgba(249,115,22,0.16),transparent_32%),linear-gradient(135deg,#180e08,#090f19)] p-7 shadow-2xl">
        <p className="text-[10px] font-black uppercase tracking-[0.26em] text-orange-300">
          Governance & control
        </p>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
          Administration Console
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
          Manage identity, RBAC, detection controls and policy switches. Every
          governance action is audited.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Tag text="RBAC" />
          <Tag text="Audit trail" />
          <Tag text="Policy engine" />
          <Tag text="Synthetic environment" />
        </div>
      </section>

      {message && (
        <div className="rounded-xl border border-cyan-900/40 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-300">
          {message}
        </div>
      )}

      <SectionCard
        eyebrow="Identity & access management"
        title="User accounts"
        description="Create accounts, change roles or change account status without mixing identity permissions with session risk."
        actions={
          <button
            type="button"
            onClick={load}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
          >
            Refresh
          </button>
        }
      >
        <form
          onSubmit={createUser}
          className="mb-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
        >
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <input
              value={newUsername}
              onChange={(event) => setNewUsername(event.target.value)}
              placeholder="New username"
              minLength={3}
              maxLength={50}
              required
              className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-700"
            />
            <input
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Temporary password"
              type="password"
              minLength={8}
              maxLength={128}
              required
              className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-700"
            />
            <select
              value={newRole}
              onChange={(event) => setNewRole(event.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white"
            >
              <option value="USER">USER</option>
              <option value="ANALYST">ANALYST</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            <button
              type="submit"
              disabled={busyKey === 'create-user'}
              className="rounded-xl bg-cyan-600 px-4 py-3 text-sm font-black text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              {busyKey === 'create-user' ? 'Creating…' : 'Create user'}
            </button>
          </div>
          <p className="mt-3 text-[10px] text-slate-600">
            Passwords are hashed with bcrypt before storage. The plaintext value
            is never written to the database.
          </p>
        </form>

        <div className="space-y-3">
          {users.map((user) => (
            <article
              key={user.id}
              className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5"
            >
              <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr_auto] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-white">{user.username}</p>
                    <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-black uppercase text-slate-400">
                      {user.role}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${
                        user.is_active === 1
                          ? 'border-emerald-800 text-emerald-300'
                          : 'border-red-800 text-red-300'
                      }`}
                    >
                      {user.is_active === 1 ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Created {new Date(user.created_at).toLocaleString()}
                  </p>
                </div>

                <label className="text-xs font-bold text-slate-500">
                  Role
                  <select
                    value={user.role}
                    onChange={(event) => changeRole(user, event.target.value)}
                    disabled={busyKey === 'role-' + user.id}
                    className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5 text-sm font-normal text-white"
                  >
                    <option value="USER">USER</option>
                    <option value="ANALYST">ANALYST</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => toggleUser(user)}
                  disabled={
                    user.id === currentUser?.id || busyKey === 'user-' + user.id
                  }
                  className={`rounded-xl border px-4 py-2.5 text-xs font-black disabled:opacity-50 ${
                    user.is_active === 1
                      ? 'border-red-800 text-red-300 hover:bg-red-950/20'
                      : 'border-emerald-800 text-emerald-300 hover:bg-emerald-950/20'
                  }`}
                >
                  {busyKey === 'user-' + user.id
                    ? 'Updating…'
                    : user.id === currentUser?.id
                      ? 'Current account'
                      : user.is_active === 1
                        ? 'Deactivate'
                        : 'Activate'}
                </button>
              </div>
            </article>
          ))}
        </div>

        {!users.length && (
          <EmptyState
            title="No users found"
            text="There are no platform accounts to manage."
          />
        )}
      </SectionCard>

      <SectionCard
        eyebrow="Synthetic deception assets"
        title="Decoy asset catalog"
        description="Create and activate or deactivate synthetic resources used by the normal and deception workspaces. No operating-system files are touched."
      >
        <form
          onSubmit={createAsset}
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-5"
        >
          <input
            value={assetName}
            onChange={(event) => setAssetName(event.target.value)}
            placeholder="Asset name"
            maxLength={120}
            required
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-cyan-700"
          />
          <select
            value={assetType}
            onChange={(event) => setAssetType(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white"
          >
            <option value="TEXT">Text</option>
            <option value="SPREADSHEET">Spreadsheet</option>
            <option value="PDF">PDF</option>
            <option value="ARCHIVE">Archive</option>
          </select>
          <select
            value={assetSensitivity}
            onChange={(event) => setAssetSensitivity(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white"
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <select
            value={assetWorkspace}
            onChange={(event) => setAssetWorkspace(event.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white"
          >
            <option value="DECOY">DECOY</option>
            <option value="NORMAL">NORMAL</option>
          </select>
          <button
            type="submit"
            disabled={busyKey === 'create-asset'}
            className="rounded-xl bg-cyan-600 px-4 py-3 text-sm font-black text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            {busyKey === 'create-asset'
              ? 'Creating…'
              : 'Create synthetic asset'}
          </button>
        </form>

        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {assets.length ? (
            assets.map((asset) => (
              <article
                key={asset.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-bold text-white">
                        {asset.name}
                      </p>
                      <span className="rounded-full border border-purple-800 bg-purple-950/20 px-2 py-1 text-[10px] font-black text-purple-300">
                        {asset.workspace_type}
                      </span>
                      <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] font-black text-slate-400">
                        {asset.sensitivity}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-slate-600">
                        {asset.is_active === 1 ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[10px] text-slate-600">
                      {asset.data_reference}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleAsset(asset)}
                    disabled={busyKey === 'asset-' + asset.id}
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-black text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                  >
                    {busyKey === 'asset-' + asset.id
                      ? 'Updating…'
                      : asset.is_active === 1
                        ? 'Disable'
                        : 'Enable'}
                  </button>
                </div>
              </article>
            ))
          ) : (
            <EmptyState
              title="No synthetic assets"
              text="Create the first normal or deception resource."
            />
          )}
        </div>
      </SectionCard>

      <section className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          eyebrow="Detection engineering"
          title="Detection rules"
          description="Configure the patterns used by the rule-based detection engine."
        >
          <form onSubmit={createRule} className="space-y-3">
            <input
              value={ruleName}
              onChange={(event) => setRuleName(event.target.value)}
              placeholder="Rule name"
              minLength={3}
              maxLength={80}
              required
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-orange-700"
            />
            <textarea
              value={ruleDescription}
              onChange={(event) => setRuleDescription(event.target.value)}
              placeholder="What suspicious pattern does this detect?"
              minLength={3}
              maxLength={500}
              required
              rows={3}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-orange-700"
            />
            <button
              type="submit"
              disabled={busyKey === 'create-rule'}
              className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-black text-white hover:bg-orange-500 disabled:opacity-50"
            >
              {busyKey === 'create-rule'
                ? 'Creating…'
                : 'Create ASSET_VIEW rule'}
            </button>
          </form>

          <div className="mt-5 space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-bold text-white">{rule.name}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {rule.description}
                    </p>
                    <p className="mt-2 text-[10px] uppercase tracking-wide text-slate-600">
                      +{rule.risk_impact} risk
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleRule(rule)}
                    disabled={busyKey === 'rule-' + rule.id}
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                  >
                    {rule.is_enabled ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          eyebrow="Policy engine"
          title="Response policies"
          description="Risk remains separate from role; policies translate risk levels into response modes."
        >
          <div className="space-y-3">
            {policies.map((policy) => (
              <div
                key={policy.id}
                className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-bold text-white">{policy.name}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-black uppercase">
                      <span className="rounded-full border border-slate-700 px-2 py-1 text-slate-400">
                        ≥ {policy.min_risk_level}
                      </span>
                      <span className="rounded-full border border-purple-800 px-2 py-1 text-purple-300">
                        → {policy.target_mode}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {policy.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePolicy(policy)}
                    disabled={busyKey === 'policy-' + policy.id}
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                  >
                    {policy.is_enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </section>

      <SectionCard
        eyebrow="Auditability"
        title="Administrative audit trail"
        description="Governance actions and access-control decisions are retained as evidence."
      >
        <div className="space-y-2">
          {auditLogs.length ? (
            auditLogs.map((log) => (
              <div
                key={log.id}
                className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:grid-cols-[200px_1fr_170px]"
              >
                <span className="text-xs font-bold text-orange-300">
                  {log.action}
                </span>
                <span className="text-xs text-slate-500">
                  {log.target_type || 'SYSTEM'} {log.target_id || ''}
                </span>
                <span className="text-[10px] text-slate-600">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))
          ) : (
            <EmptyState
              title="No audit entries"
              text="Administrative actions will appear here."
            />
          )}
        </div>
      </SectionCard>
    </div>
  )
}

function Tag({ text }) {
  return (
    <span className="rounded-full border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-slate-500">
      {text}
    </span>
  )
}

export default AdminConsole
