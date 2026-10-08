export function formatSessionId(id) {
  return id ? id.slice(0, 8) + '…' : '—'
}

export function riskTone(level) {
  return (
    {
      LOW: 'green',
      MEDIUM: 'amber',
      HIGH: 'red',
      CRITICAL: 'red',
    }[level] || 'cyan'
  )
}
