require('dotenv').config()

const { createUser } = require('../src/services/authService')

async function main() {
  const [username, password, role = 'USER'] = process.argv.slice(2)

  if (!username || !password) {
    console.error(
      'Usage: node scripts/create-user.js <username> <password> [ADMIN|ANALYST|USER]'
    )
    process.exit(1)
  }

  if (!['ADMIN', 'ANALYST', 'USER'].includes(role)) {
    console.error('Role must be ADMIN, ANALYST, or USER')
    process.exit(1)
  }

  try {
    const user = await createUser({ username, password, role })
    console.log(`Created ${user.role} user: ${user.username}`)
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      console.error('Username already exists')
      process.exit(1)
    }

    throw error
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
