# DecoyDesk QA Checklist

## Safety before rehearsal

- [ ] Confirm the desktop app points to the intended demo database.
- [ ] Preserve the current database; do not reset/delete it as a shortcut.
- [ ] Use only demo accounts and synthetic file content.
- [ ] Confirm ADMIN TOTP is enrolled and the authenticator is available.
- [ ] Keep `server/.env`, tokens, MFA setup keys, and database secrets out of screenshots and presentations.

## Automated acceptance gate

Run from `D:\DecoyDesk` with a disposable database so the live demo database is not used as a test write target:

```powershell
Set-Location D:\DecoyDesk
$oldDbPath = $env:DECOYDESK_DB_PATH
$testDb = Join-Path $env:TEMP ("DecoyDesk-Acceptance-" + [guid]::NewGuid().ToString("N") + ".db")
$env:DECOYDESK_DB_PATH = $testDb
try {
    node tools\decoydesk-acceptance.js
    if ($LASTEXITCODE -ne 0) { throw "DecoyDesk acceptance gate failed." }
} finally {
    Remove-Item "$testDb", "$testDb-wal", "$testDb-shm" -Force -ErrorAction SilentlyContinue
    if ($null -eq $oldDbPath) {
        Remove-Item Env:DECOYDESK_DB_PATH -ErrorAction SilentlyContinue
    } else {
        $env:DECOYDESK_DB_PATH = $oldDbPath
    }
}
```

Latest verified acceptance result (27 November 2026): **PASS** — 16 Jest suites / 73 tests; all 15 API smoke scenarios; frontend ESLint and Vite production build; Electron navigation-security tests (2/2); Electron syntax checks; deep audit; Electron E2E including the scorecard UI; and zero renderer errors. The run used a disposable database under `.audit-temp`; it did not use the live demo database. Re-run the gate after code changes and do not present an older pass as current.

## USER manual check

- [ ] USER login reaches Personal Workspace.
- [ ] Only ordinary workspace functions are visible; no risk score, open-alert count, detection feed, or admin controls.
- [ ] Preview synthetic text, spreadsheet/document, and archive artifacts where prepared.
- [ ] Search/filter the workspace.
- [ ] Open synthetic resources until the prepared scenario switches the session to DECEPTION.
- [ ] Public catalog remains 17 stable entries; content changes through the same public identifiers.
- [ ] USER responses do not expose internal NORMAL/DECOY markers or internal backing IDs.
- [ ] Direct GET preview records an ASSET_VIEW event and applies the same final-mode decision as Open.
- [ ] If a preview/open event changes the session to DECEPTION, the same response contains only the paired DECOY preview.
- [ ] If a DECOY counterpart is missing, preview/open returns a fail-closed response without preview content.
- [ ] HIGH/CRITICAL risk outside DECEPTION cannot retrieve content through direct preview.
- [ ] USER cannot access Security Investigation, Security Center, or administration APIs.

## ADMIN manual check

- [ ] Admin password login completes the TOTP authenticator flow.
- [ ] Command Center displays current security posture and alerts.
- [ ] Session Monitor displays sessions for investigation.
- [ ] Security Center shows detection evidence and alerts.
- [ ] Security Investigation shows timeline, source IP, outcome/action, session, related alerts, and recent sessions.
- [ ] Search/filter works on the investigation view.
- [ ] The demo ADMIN login is visible as an event, but the password is not rendered.
- [ ] Administration mutations and synthetic asset governance preview are available only from an eligible LOW-risk, NORMAL ADMIN session.
- [ ] A MEDIUM/HIGH-risk ADMIN cannot fetch synthetic asset content through the Administration preview endpoint.
- [ ] Scenario Outcome Scorecards persist after a scenario run and report detection, risk, policy, alert and synthetic-evidence checks.
- [ ] One ADMIN cannot read another ADMIN's simulation scorecards.
- [ ] High-impact user/rule/policy/asset changes are audited.
- [ ] USER receives 403 on the protected investigation API; missing authentication receives 401.

## Suspicious-login correlation scenario

- [ ] Use an isolated test/demo database and a controlled source IP.
- [ ] Generate at least five failed login records within 15 minutes across at least three usernames from that IP.
- [ ] Complete a valid login from the same source IP.
- [ ] Confirm detection `SUCCESSFUL_LOGIN_AFTER_IP_SPRAY`, correlation audit evidence, risk/policy update, and the alert appear in admin investigation.
- [ ] Confirm a below-threshold attempt sequence does not create that correlation detection.
- [ ] Do not place passwords in test evidence, screenshots, or logs.

## Final evidence and handoff

- [ ] Review `docs/DEMO_EVIDENCE.md` and the screenshots under `docs/demo-screenshots/`.
- [ ] Review `docs/VIVA_PREPARATION.md`.
- [ ] Confirm the source/database checkpoint exists before making any late code changes.
- [ ] Record whether the latest gate was actually re-run after the last code change.
- [ ] Do not label the educational simulation as production-certified or independently penetration-tested.
