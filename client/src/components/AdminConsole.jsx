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
  const [selectedAsset, setSelectedAsset] = useState(null)
  const [assetPreview, setAssetPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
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

      const safeAssets = (assetsResponse.data.assets || []).map((asset) => ({
        ...asset,
        id: String(asset.id),
      }))
      setUsers(usersResponse.data.users)
      setRules(rulesResponse.data.rules)
      setPolicies(policiesResponse.data.policies)
      setAssets(safeAssets)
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

      const createdAsset = { ...response.data.asset, id: String(response.data.asset.id) }
      setAssets((previous) => [createdAsset, ...previous])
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

  const previewAsset = async (asset) => {
    // Use the canonical string ID returned by the same API list endpoint.
    if (previewLoading) return
    const normalizedAsset = { ...asset, id: String(asset.id) }
    setSelectedAsset(normalizedAsset)
    setAssetPreview(null)
    setPreviewError('')
    setPreviewLoading(true)
    setMessage('')

    try {
      const previewParams = new URLSearchParams({
        name: normalizedAsset.name,
        workspaceType: normalizedAsset.workspace_type,
        type: normalizedAsset.type,
      })
      const response = await api.get(
        '/api/admin/assets/' + encodeURIComponent(normalizedAsset.id) + '/preview?' + previewParams.toString()
      )
      if (!response.data?.preview || !response.data.preview.format) {
        throw new Error('The preview response did not contain a supported file format.')
      }
      setAssetPreview(response.data.preview)
    } catch (error) {
      const reason =
        error.response?.data?.message ||
        error.message ||
        'Unable to preview this synthetic asset'
      setPreviewError(reason)
      setMessage(reason)
      setAssetPreview(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  const closeAssetPreview = () => {
    setSelectedAsset(null)
    setAssetPreview(null)
    setPreviewError('')
    setPreviewLoading(false)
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
    <div className="space-y-4">
      <section className="rounded-2xl border border-orange-900/50 bg-[linear-gradient(135deg,#180e08,#090f19)] px-5 py-4 shadow-lg">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-orange-300">
              Governance & control
            </p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">
              Administration Console
            </h1>
            <p className="mt-1 text-sm leading-5 text-slate-400">
              Manage user access, detection rules, synthetic assets and policies.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-400">
            All changes are audited
          </span>
        </div>
      </section>

      <nav aria-label="Administration sections" className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-950/30 p-2">
        {[
          ['admin-users', 'User access'],
          ['admin-assets', 'Synthetic assets'],
          ['admin-rules', 'Detection rules'],
          ['admin-policies', 'Response policies'],
          ['admin-audit', 'Audit trail'],
        ].map(([id, label]) => (
          <a
            key={id}
            href={'#' + id}
            className="rounded-lg border border-slate-800 px-3 py-2 text-xs font-bold text-slate-300 transition hover:border-cyan-700 hover:bg-slate-900 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-500"
          >
            {label}
          </a>
        ))}
      </nav>

      {message && (
        <div className="rounded-xl border border-cyan-900/40 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-300">
          {message}
        </div>
      )}

      <section className="flex items-start gap-3 rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-900/50 text-lg text-emerald-300" aria-hidden="true">✓</span>
        <div>
          <p className="text-sm font-bold text-emerald-200">Admin MFA enforced</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            ADMIN sign-ins require a password plus a fresh Microsoft Authenticator code. TOTP secrets are encrypted, challenges expire after five minutes, and replayed codes are rejected. USER and ADMIN sign-ins are unchanged.
          </p>
        </div>
      </section>

      <SectionCard
        id="admin-users"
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
        id="admin-assets"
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
            <option value="TEXT">Text / Notepad</option>
            <option value="SPREADSHEET">Excel workbook</option>
            <option value="PDF">PDF report</option>
            <option value="DOCX">Word document</option>
            <option value="PPTX">PowerPoint presentation</option>
            <option value="ARCHIVE">ZIP archive</option>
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
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => previewAsset(asset)}
                      disabled={previewLoading}
                      className="rounded-xl border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-xs font-black text-cyan-200 transition hover:border-cyan-600 hover:bg-cyan-950/60 disabled:cursor-wait disabled:opacity-60"
                    >
                      {previewLoading && selectedAsset?.id === asset.id
                        ? 'Opening…'
                        : 'Open file'}
                    </button>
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

      {selectedAsset && (
        <AssetPreviewModal
          asset={selectedAsset}
          preview={assetPreview}
          loading={previewLoading}
          error={previewError}
          onClose={closeAssetPreview}
        />
      )}

      <section className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          id="admin-rules"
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
          id="admin-policies"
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
        id="admin-audit"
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

function AssetPreviewModal({ asset, preview, loading, error, onClose }) {
  const isDecoy = asset.workspace_type === 'DECOY'

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-asset-preview-title"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider ${isDecoy ? 'border-fuchsia-700 bg-fuchsia-950/40 text-fuchsia-200' : 'border-emerald-700 bg-emerald-950/40 text-emerald-200'}`}>
                {asset.workspace_type}
              </span>
              <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400">
                {asset.sensitivity}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Synthetic demo file
              </span>
            </div>
            <h2 id="admin-asset-preview-title" className="mt-2 truncate text-xl font-black text-white">
              {asset.name}
            </h2>
            <p className="mt-1 break-all text-[10px] text-slate-500">{asset.data_reference}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800">
            Close
          </button>
        </header>

        <div className="min-h-0 overflow-auto p-5 sm:p-7">
          {error && (
            <div role="alert" className="mb-5 rounded-xl border border-amber-700 bg-amber-950/30 p-4 text-sm text-amber-200">
              <p className="font-bold">Unable to load this synthetic file.</p>
              <p className="mt-1 break-words">{error}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 rounded-lg border border-amber-600 px-3 py-1.5 text-xs font-bold hover:bg-amber-900/40"
              >
                Refresh console
              </button>
            </div>
          )}
          {!loading && !preview && !error && (
            <div role="alert" className="mb-5 rounded-xl border border-amber-700 bg-amber-950/30 p-4 text-sm text-amber-200">
              No preview content was returned for this file.
            </div>
          )}
          <div className={`mb-5 rounded-2xl border p-4 ${isDecoy ? 'border-fuchsia-800/70 bg-fuchsia-950/25' : 'border-emerald-800/70 bg-emerald-950/20'}`}>
            <p className={`text-xs font-black uppercase tracking-[0.18em] ${isDecoy ? 'text-fuchsia-200' : 'text-emerald-200'}`}>
              {preview?.banner || (isDecoy ? 'DECOY RESOURCE — SYNTHETIC TRAP CONTENT' : 'NORMAL RESOURCE — SYNTHETIC TRAINING CONTENT')}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              {isDecoy
                ? 'Demo point: this is a decoy copy containing trap indicators. Opening it from a user session in deception mode can generate telemetry and detections.'
                : 'Demo point: this is the standard synthetic resource. It is used to compare normal workspace content with the controlled decoy resource.'}
            </p>
          </div>

          {loading && (
            <div className="flex min-h-48 items-center justify-center text-sm font-bold text-slate-400">
              Loading synthetic preview…
            </div>
          )}

          {!loading && preview?.format === 'TEXT' && (
            <pre className="overflow-auto rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm leading-7 text-emerald-200 whitespace-pre-wrap">{preview.content}</pre>
          )}

          {!loading && preview?.format === 'SPREADSHEET' && (
            <div className="overflow-x-auto rounded-2xl border border-slate-800">
              <table className="min-w-full divide-y divide-slate-800 text-left text-sm">
                <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    {preview.columns?.map((column) => <th key={column} className="px-4 py-3 font-bold">{column}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-slate-950">
                  {preview.rows?.map((row, rowIndex) => (
                    <tr key={rowIndex} className="hover:bg-slate-900/70">
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className="px-4 py-3 text-slate-200">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && preview?.format === 'DOCUMENT' && (
            <article className="rounded-md border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-9">
              <p className="text-[10px] font-black uppercase tracking-widest text-blue-700">
                {asset.type === 'DOCX' ? 'Word document preview' : 'PDF report preview'}
              </p>
              <h3 className="mt-3 text-2xl font-black text-slate-950">{preview.title}</h3>
              {preview.subtitle && <p className="mt-2 text-sm text-slate-500">{preview.subtitle}</p>}
              {preview.metadata && <dl className="mt-4 grid gap-2 sm:grid-cols-2">{Object.entries(preview.metadata).map(([key, value]) => <div key={key} className="flex gap-2 text-xs"><dt className="min-w-28 font-bold text-slate-500">{key.replace(/([A-Z])/g, ' $1')}</dt><dd className="text-slate-700">{value}</dd></div>)}</dl>}
              <div className="mt-6 space-y-4 text-sm leading-7 text-slate-700">
                {preview.sections?.map((section, index) => <section key={section.heading || index}>{section.heading && <h4 className="mb-1 font-black text-slate-900">{section.heading}</h4>}{section.text && <p>{section.text}</p>}</section>)}
                {preview.paragraphs?.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              </div>
              {preview.columns?.length > 0 && preview.rows?.length > 0 && <div className="mt-6 overflow-auto"><p className="mb-2 text-sm font-black">{preview.tableTitle || 'Supporting schedule'}</p><table className="min-w-full text-left text-xs"><thead className="bg-slate-100 text-slate-700"><tr>{preview.columns.map((column) => <th key={column} className="whitespace-nowrap px-3 py-2">{column}</th>)}</tr></thead><tbody>{preview.rows.map((row, index) => <tr key={index} className="border-b border-slate-200">{row.map((cell, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-3 py-2">{cell}</td>)}</tr>)}</tbody></table></div>}
              {preview.footer && <p className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-400">{preview.footer}</p>}
            </article>
          )}

          {!loading && preview?.format === 'PRESENTATION' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
                <p className="text-[10px] font-black uppercase tracking-wide text-orange-600">PowerPoint preview</p>
                <h3 className="mt-2 text-2xl font-black">{preview.title}</h3>
                {preview.subtitle && <p className="mt-1 text-sm text-slate-500">{preview.subtitle}</p>}
                {preview.metadata && <p className="mt-3 text-xs text-slate-500">{Object.entries(preview.metadata).map(([key, value]) => key + ': ' + value).join(' • ')}</p>}
              </div>
              <div className="grid gap-4 xl:grid-cols-2">{(preview.slides || []).map((slide, index) => <article key={slide.title || index} className="aspect-video overflow-hidden rounded-xl border border-slate-300 bg-white p-5 text-slate-900"><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Slide {index + 1}</p><h4 className="mt-4 text-xl font-black">{slide.title}</h4><ul className="mt-4 space-y-2 text-sm text-slate-700">{(slide.bullets || []).map((bullet) => <li key={bullet}>• {bullet}</li>)}</ul></article>)}</div>
            </div>
          )}

          {!loading && preview?.format === 'ARCHIVE' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {preview.entries?.map((entry) => (
                <article key={entry} className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 font-black text-cyan-300">▤</span>
                  <div>
                    <p className="text-sm font-bold text-slate-100">{entry}</p>
                    <p className="mt-1 text-xs text-slate-500">Synthetic archive entry</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/70 px-5 py-3">
          <p className="text-[10px] text-slate-500">Read-only preview · Preview access is recorded in the audit log</p>
          <span className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase ${isDecoy ? 'bg-fuchsia-950 text-fuchsia-200' : 'bg-emerald-950 text-emerald-200'}`}>
            {isDecoy ? 'Deception demo' : 'Normal demo'}
          </span>
        </footer>
      </section>
    </div>
  )
}

export default AdminConsole
