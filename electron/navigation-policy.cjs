function isAllowedNavigation(target, options = {}) {
  let parsed
  try {
    parsed = new URL(target)
  } catch {
    return false
  }

  const { packaged = false, useDistBuild = false, devUrl = 'http://localhost:5173' } = options

  if (packaged || useDistBuild) {
    return parsed.protocol === 'decoydesk:' &&
      parsed.hostname === 'app' &&
      parsed.port === '' &&
      parsed.username === '' &&
      parsed.password === ''
  }

  let devOrigin
  try {
    devOrigin = new URL(devUrl)
  } catch {
    return false
  }

  // Compare parsed origin fields instead of a string prefix: otherwise a
  // lookalike host (localhost:5173.attacker.example) could pass the check.
  return parsed.protocol === devOrigin.protocol &&
    parsed.hostname === devOrigin.hostname &&
    parsed.port === devOrigin.port &&
    parsed.username === '' &&
    parsed.password === ''
}

module.exports = { isAllowedNavigation }
