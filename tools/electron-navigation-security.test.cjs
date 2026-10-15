const test = require('node:test')
const assert = require('node:assert/strict')
const { isAllowedNavigation } = require('../electron/navigation-policy.cjs')

test('packaged navigation accepts only the DecoyDesk app origin', () => {
  const options = { packaged: true }
  assert.equal(isAllowedNavigation('decoydesk://app/index.html', options), true)
  assert.equal(isAllowedNavigation('https://example.com', options), false)
  assert.equal(isAllowedNavigation('decoydesk://app.attacker.example/index.html', options), false)
  assert.equal(isAllowedNavigation('decoydesk://app:4321/index.html', options), false)
  assert.equal(isAllowedNavigation('decoydesk://user@app/index.html', options), false)
})

test('development navigation compares the parsed origin, not a string prefix', () => {
  const options = { devUrl: 'http://localhost:5173' }
  assert.equal(isAllowedNavigation('http://localhost:5173/', options), true)
  assert.equal(isAllowedNavigation('http://localhost:5173/src/main.jsx', options), true)
  assert.equal(isAllowedNavigation('http://localhost:5173.attacker.example/', options), false)
  assert.equal(isAllowedNavigation('http://localhost:5174/', options), false)
  assert.equal(isAllowedNavigation('https://localhost:5173/', options), false)
  assert.equal(isAllowedNavigation('http://user@localhost:5173/', options), false)
})
