const { spawn, spawnSync } = require('child_process')
const path = require('path')
const db = require('../server/src/db/init')
const ROOT = path.resolve(__dirname, '..')
const SERVER_DIR = path.join(ROOT, 'server')
const CLIENT_DIR = path.join(ROOT, 'client')
const PORT = 5099
const BASE_URL = 'http://127.0.0.1:' + PORT

const smokeScripts = [
  'smoke-auth.js',
  'smoke-rbac.js',
  'smoke-risk.js',
  'smoke-session.js',
  'smoke-workspace.js',
  'smoke-event.js',
  'smoke-detection.js',
  'smoke-risk-engine.js',
  'smoke-policy.js',
  'smoke-deception.js',
  'smoke-alert.js',
  'smoke-dashboard.js',
  'smoke-replay.js',
  'smoke-wow.js',
  'smoke-mitre.js',
]

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    shell: false,
  })

  if (result.status !== 0) {
    throw new Error(
      'Command failed: ' + command + ' ' + args.join(' ')
    )
  }
}

async function waitForHealth() {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      const response = await fetch(BASE_URL + '/api/health')
      if (response.ok) return
    } catch {
      // The server may still be starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error('Backend did not become healthy on port ' + PORT)
}

async function main() {
  const env = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: 'test',
  }

  let serverProcess

  try {
    console.log('\n=== DECOYDESK ACCEPTANCE GATE ===\n')

    serverProcess = spawn(
      process.execPath,
      [path.join(SERVER_DIR, 'src', 'server.js')],
      {
        cwd: SERVER_DIR,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      }
    )

    serverProcess.stdout.on('data', (data) => process.stdout.write(data))
    serverProcess.stderr.on('data', (data) => process.stderr.write(data))

    await waitForHealth()
    console.log('ACCEPTANCE_BACKEND=READY')

    db.prepare(
      "DELETE FROM detection_rules WHERE name LIKE 'WOW_TEST_%'"
    ).run()

    run(
      process.execPath,
      [path.join(SERVER_DIR, 'node_modules', 'jest', 'bin', 'jest.js'), '--runInBand'],
      SERVER_DIR,
      env
    )
    console.log('ACCEPTANCE_JEST=PASS')

    for (const script of smokeScripts) {
      run(
        process.execPath,
        [path.join(SERVER_DIR, 'scripts', script), BASE_URL],
        SERVER_DIR,
        env
      )
    }
    console.log('ACCEPTANCE_SMOKES=PASS')

    db.prepare(
      "DELETE FROM detection_rules WHERE name LIKE 'WOW_TEST_%'"
    ).run()

    const frontendEnv = {
      ...env,
      NODE_ENV: 'production',
    }

    run(
      process.execPath,
      [path.join(CLIENT_DIR, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.'],
      CLIENT_DIR,
      frontendEnv
    )
    console.log('ACCEPTANCE_LINT=PASS')

    run(
      process.execPath,
      [path.join(CLIENT_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'],
      CLIENT_DIR,
      frontendEnv
    )
    console.log('ACCEPTANCE_FRONTEND_BUILD=PASS')

    run(process.execPath, ['--check', path.join(ROOT, 'electron', 'main.cjs')], ROOT, env)
    run(process.execPath, ['--check', path.join(ROOT, 'electron', 'preload.cjs')], ROOT, env)
    run(process.execPath, ['--check', path.join(ROOT, 'tools', 'deep-audit.cjs')], ROOT, env)
    run(process.execPath, ['--check', path.join(ROOT, 'tools', 'electron-e2e.cjs')], ROOT, env)
    console.log('ACCEPTANCE_ELECTRON_SYNTAX=PASS')

    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill('SIGTERM')
      await new Promise((resolve) => setTimeout(resolve, 500))
    }

    run(process.execPath, [path.join(ROOT, 'tools', 'deep-audit.cjs')], ROOT, env)
    console.log('ACCEPTANCE_DEEP_AUDIT=PASS')

    run(
      process.execPath,
      [path.join(CLIENT_DIR, 'node_modules', 'electron', 'cli.js'), path.join(ROOT, 'tools', 'electron-e2e.cjs')],
      CLIENT_DIR,
      env
    )
    console.log('ACCEPTANCE_ELECTRON_E2E=PASS')

    console.log('\nACCEPTANCE_GATE=PASS')
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM')
    }

    db.close()
  }
}

main().catch((error) => {
  console.error('\nACCEPTANCE_GATE=FAIL')
  console.error(error)
  process.exit(1)
})
