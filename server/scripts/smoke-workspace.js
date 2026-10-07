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

    if (workspace.workspaceType !== 'NORMAL') {
      throw new Error('NORMAL_WORKSPACE_NOT_SELECTED')
    }

    if (!Array.isArray(workspace.assets) || workspace.assets.length < 6) {
      throw new Error('NORMAL_ASSETS_NOT_SEEDED')
    }

    if (workspace.assets.some((asset) => asset.workspace_type !== 'NORMAL')) {
      throw new Error('DECOY_ASSET_LEAK_IN_NORMAL_WORKSPACE')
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
      throw new Error('NORMAL_ASSET_HTTP_' + normalAssetResponse.status)
    }

    const decoyAssetId = normalAsset.id.replace('-normal', '-decoy')
    const blockedDecoy = await fetch(
      baseUrl + '/api/workspace/assets/' + decoyAssetId,
      {
        headers: {
          authorization: 'Bearer ' + loginData.token,
        },
      }
    )

    if (blockedDecoy.status !== 404) {
      throw new Error('DECOY_ASSET_SHOULD_BE_HIDDEN')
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

    if (deceptionWorkspace.workspaceType !== 'DECOY') {
      throw new Error('DECOY_WORKSPACE_NOT_SELECTED')
    }

    if (
      !deceptionWorkspace.assets.length ||
      deceptionWorkspace.assets.some((asset) => asset.workspace_type !== 'DECOY')
    ) {
      throw new Error('DECOY_ASSET_SET_INVALID')
    }

    const normalStillHidden = await fetch(
      baseUrl + '/api/workspace/assets/' + normalAsset.id,
      {
        headers: {
          authorization: 'Bearer ' + loginData.token,
        },
      }
    )

    if (normalStillHidden.status !== 404) {
      throw new Error('NORMAL_ASSET_SHOULD_BE_HIDDEN_IN_DECEPTION')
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
