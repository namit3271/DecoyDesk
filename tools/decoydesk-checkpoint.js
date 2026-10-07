const { spawn, execFileSync } = require('child_process')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const CLIENT = path.join(ROOT, 'client')
const SERVER = path.join(ROOT, 'server')
const SMOKE_AUTH = path.join(SERVER, 'scripts', 'smoke-auth.js')

const FRONTEND_URL = 'http://127.0.0.1:5199'
const BACKEND_URL = 'http://127.0.0.1:5099'

const args = process.argv.slice(2)
const skipCommit = args.includes('--skip-commit')
const messageIndex = args.indexOf('--commit-message')
const commitMessage = messageIndex >= 0 ? args[messageIndex + 1] : ''

function step(number, title) {
  console.log('\n[' + number + '/8] ' + title)
}

function run(command, commandArgs, cwd, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
      windowsHide: true,
      shell: command.toLowerCase().endsWith('.cmd'),
    })

    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(command + ' exited with code ' + code))
      }
    })
  })
}

function start(command, commandArgs, cwd, env = {}) {
  return spawn(command, commandArgs, {
    cwd,
    env: { ...process.env, ...env },
    stdio: 'ignore',
    windowsHide: true,
    shell: command.toLowerCase().endsWith('.cmd'),
  })
}

function stop(child) {
  if (!child || child.killed) return

  try {
    execFileSync(
      'taskkill',
      ['/PID', String(child.pid), '/T', '/F'],
      { stdio: 'ignore' }
    )
  } catch {
    child.kill()
  }
}

async function waitForHttp(url, child, label) {
  const deadline = Date.now() + 20000

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) {
        console.log('-> ' + label + ' HTTP check passed: ' + response.status)
        return
      }
    } catch {
    }

    if (child.exitCode !== null) {
      throw new Error(label + ' exited before the endpoint became ready')
    }

    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error(label + ' did not become ready within 20 seconds')
}

async function main() {
  let clientProcess
  let serverProcess

  try {
    process.chdir(ROOT)

    step(1, 'Git safety checks')
    await run('git', ['status', '--short'], ROOT)
    await run('git', ['diff', '--check'], ROOT)

    step(2, 'Frontend lint')
    await run('npm.cmd', ['run', 'lint'], CLIENT)

    step(3, 'Frontend production build')
    await run('npm.cmd', ['run', 'build'], CLIENT)

    step(4, 'Frontend dev-server smoke test')
    clientProcess = start(
      'npm.cmd',
      ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5199', '--strictPort'],
      CLIENT
    )
    await waitForHttp(FRONTEND_URL, clientProcess, 'React/Vite')
    stop(clientProcess)
    clientProcess = undefined

    step(5, 'Backend server + health API smoke test')
    serverProcess = start('node', ['src/server.js'], SERVER, { PORT: '5099' })
    await waitForHttp(BACKEND_URL + '/api/health', serverProcess, 'Express backend')

    const health = await fetch(BACKEND_URL + '/api/health').then((response) => {
      if (!response.ok) throw new Error('Health API returned ' + response.status)
      return response.json()
    })

    if (health.status !== 'ok' || health.database !== 'ok') {
      throw new Error('Health API or SQLite check failed')
    }

    console.log('-> /api/health + SQLite check passed')

    step(6, 'Authentication API smoke test')
    await run('node', [SMOKE_AUTH, BACKEND_URL], SERVER)

    step(7, 'Final Git validation')
    await run('git', ['diff', '--check'], ROOT)
    await run('git', ['status', '--short'], ROOT)
    await run('git', ['diff', '--stat'], ROOT)

    if (skipCommit) {
      console.log('\nVALIDATION PASSED. Commit intentionally skipped.')
      return
    }

    if (!commitMessage) {
      throw new Error('Use --commit-message "Your message" or --skip-commit')
    }

    step(8, 'Git checkpoint commit')
    await run('git', ['add', '--all'], ROOT)
    await run('git', ['commit', '-m', commitMessage], ROOT)
    await run('git', ['status', '--short'], ROOT)

    console.log('\nCHECKPOINT PASSED AND COMMITTED SUCCESSFULLY.')
  } finally {
    stop(clientProcess)
    stop(serverProcess)
  }
}

main().catch((error) => {
  console.error('\nCHECKPOINT FAILED:', error.message)
  process.exit(1)
})
