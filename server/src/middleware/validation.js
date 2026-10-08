function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validateCredentials(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') {
    return 'Username and password are required'
  }

  const normalizedUsername = username.trim()

  if (normalizedUsername.length < 3 || normalizedUsername.length > 50) {
    return 'Username must be between 3 and 50 characters'
  }

  if (password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters'
  }

  return null
}

function validateEventPayload(body, eventTypes) {
  const {
    eventType,
    action,
    assetId = null,
    source = 'client',
    riskImpact = 0,
    details = {},
  } = body

  if (!eventTypes.includes(eventType)) {
    return 'Unsupported event type'
  }

  if (
    typeof action !== 'string' ||
    action.trim().length === 0 ||
    action.length > 100
  ) {
    return 'action must be a non-empty string up to 100 characters'
  }

  if (
    assetId !== null &&
    (typeof assetId !== 'string' || assetId.length > 100)
  ) {
    return 'assetId must be a string up to 100 characters or null'
  }

  if (
    typeof source !== 'string' ||
    source.trim().length === 0 ||
    source.length > 100
  ) {
    return 'source must be a non-empty string up to 100 characters'
  }

  if (!Number.isInteger(riskImpact) || riskImpact < -100 || riskImpact > 100) {
    return 'riskImpact must be an integer between -100 and 100'
  }

  if (!isPlainObject(details)) {
    return 'details must be a JSON object'
  }

  return null
}

function validateRole(role) {
  return ['ADMIN', 'ANALYST', 'USER'].includes(role)
    ? null
    : 'Role must be ADMIN, ANALYST, or USER'
}

function validateAsset(payload) {
  const { name, type, sensitivity, workspaceType } = payload

  if (
    typeof name !== 'string' ||
    name.trim().length < 1 ||
    name.trim().length > 120 ||
    !['SPREADSHEET', 'PDF', 'TEXT', 'ARCHIVE'].includes(type) ||
    !['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(sensitivity) ||
    !['NORMAL', 'DECOY'].includes(workspaceType)
  ) {
    return 'Invalid synthetic asset configuration'
  }

  return null
}

function validateDetectionRule(payload, eventTypes) {
  const {
    name,
    description,
    eventType,
    threshold,
    windowSeconds,
    riskImpact,
    workspaceType = null,
  } = payload

  if (
    typeof name !== 'string' ||
    name.trim().length < 3 ||
    name.trim().length > 80 ||
    typeof description !== 'string' ||
    description.trim().length < 3 ||
    description.trim().length > 500 ||
    !eventTypes.includes(eventType) ||
    !Number.isInteger(threshold) ||
    threshold < 1 ||
    threshold > 10000 ||
    !Number.isInteger(windowSeconds) ||
    windowSeconds < 1 ||
    windowSeconds > 86400 ||
    !Number.isInteger(riskImpact) ||
    riskImpact < 0 ||
    riskImpact > 100 ||
    (workspaceType !== null && !['NORMAL', 'DECOY'].includes(workspaceType))
  ) {
    return 'Invalid detection rule configuration'
  }

  return null
}

module.exports = {
  isPlainObject,
  validateCredentials,
  validateEventPayload,
  validateAsset,
  validateDetectionRule,
  validateRole,
}
