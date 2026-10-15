const crypto = require('crypto')
const db = require('../src/db/init')
const { createUser } = require('../src/services/authService')

async function login(baseUrl, username, password) {
  const response = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (response.status !== 200) {
    throw new Error('LOGIN_HTTP_' + response.status)
  }

  return response.json()
}

async function main() {
  const baseUrl = process.argv[2] || 'http://127.0.0.1:5000'
  const suffix = crypto.randomBytes(6).toString('hex')
  const password = 'Temp_' + crypto.randomBytes(12).toString('hex')
  let user

  try {
    user = await createUser({
      username: 'workspace_' + suffix,
      password,
      role: 'USER',
    })

    const unauthenticated = await fetch(baseUrl + '/api/workspace')
    if (unauthenticated.status !== 401) {
      throw new Error('UNAUTH_WORKSPACE_EXPECTED_401_GOT_' + unauthenticated.status)
    }

    const loginData = await login(baseUrl, user.username, password)

    const workspaceResponse = await fetch(baseUrl + '/api/workspace', {
      headers: {
        authorization: 'Bearer ' + loginData.token,
      },
    })

    if (workspaceResponse.status !== 200) {
      throw new Error('WORKSPACE_HTTP_' + workspaceResponse.status)
    }

    const workspace = await workspaceResponse.json()
    const sessionMode = db
      .prepare('SELECT mode FROM sessions WHERE id = ?')
      .get(loginData.session.id)?.mode

    if (!['NORMAL', 'MONITORED', 'DECEPTION'].includes(sessionMode)) {
      throw new Error('SESSION_MODE_INVALID')
    }

    if (workspace.title !== 'My Workspace') {
      throw new Error('USER_WORKSPACE_CONTRACT_INVALID')
    }

    if (!Array.isArray(workspace.assets) || workspace.assets.length < 6) {
      throw new Error('USER_WORKSPACE_ASSETS_NOT_SEEDED')
    }

    if (
      workspace.assets.some(
        (asset) =>
          Object.prototype.hasOwnProperty.call(asset, 'sensitivity') ||
          Object.prototype.hasOwnProperty.call(asset, 'workspace_type') ||
          Object.prototype.hasOwnProperty.call(asset, 'data_reference')
      )
    ) {
      throw new Error('INTERNAL_WORKSPACE_METADATA_LEAK')
    }

    const normalAsset = workspace.assets[0]
    const normalAssetResponse = await fetch(
      baseUrl + '/api/workspace/assets/' + normalAsset.id,
      {
        headers: {
          authorization: 'Bearer ' + loginData.token,
        },
      }
    )

    if (normalAssetResponse.status !== 200) {
      throw new Error('VISIBLE_ASSET_HTTP_' + normalAssetResponse.status)
    }

    const internalAsset = db
      .prepare(
        'SELECT id, workspace_type FROM assets WHERE name = ? AND type = ? AND workspace_type = ? LIMIT 1'
      )
      .get(
        normalAsset.name,
        normalAsset.type,
        sessionMode === 'DECEPTION' ? 'DECOY' : 'NORMAL'
      )

    if (!internalAsset || internalAsset.id !== normalAsset.id) {
      throw new Error('VISIBLE_ASSET_MAPPING_INVALID')
    }

    const counterpartId =
      sessionMode === 'DECEPTION'
        ? normalAsset.id.replace('-decoy', '-normal')
        : normalAsset.id.replace('-normal', '-decoy')

    const blockedCounterpart = await fetch(
      baseUrl + '/api/workspace/assets/' + counterpartId,
      {
        headers: {
          authorization: 'Bearer ' + loginData.token,
        },
      }
    )

    if (blockedCounterpart.status !== 404) {
      throw new Error('UNAUTHORIZED_WORKSPACE_ASSET_SHOULD_BE_HIDDEN')
    }

    db.prepare(
      "UPDATE sessions SET mode = 'DECEPTION' WHERE id = ?"
    ).run(loginData.session.id)

    const deceptionResponse = await fetch(baseUrl + '/api/workspace', {
      headers: {
        authorization: 'Bearer ' + loginData.token,
      },
    })

    if (deceptionResponse.status !== 200) {
      throw new Error('DECEPTION_WORKSPACE_HTTP_' + deceptionResponse.status)
    }

    const deceptionWorkspace = await deceptionResponse.json()

    if (deceptionWorkspace.title !== 'My Workspace') {
      throw new Error('DECOY_USER_WORKSPACE_CONTRACT_INVALID')
    }

    if (
      !deceptionWorkspace.assets.length ||
      deceptionWorkspace.assets.some(
        (asset) =>
          Object.prototype.hasOwnProperty.call(asset, 'sensitivity') ||
          Object.prototype.hasOwnProperty.call(asset, 'workspace_type') ||
          Object.prototype.hasOwnProperty.call(asset, 'data_reference')
      )
    ) {
      throw new Error('DECOY_INTERNAL_METADATA_LEAK')
    }

    const firstDecoyAsset = deceptionWorkspace.assets[0]
    if (!firstDecoyAsset) {
      throw new Error('DECOY_WORKSPACE_EMPTY')
    }

    console.log('WORKSPACE_SMOKE=PASS')
  } finally {
    if (user) {
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
