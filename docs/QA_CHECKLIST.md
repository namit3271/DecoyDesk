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

Latest recorded final-regression result for the code checkpoint: **PASS** — 11 Jest suites / 55 tests; 15 smoke checks; frontend ESLint and production build; Electron navigation-security tests; deep audit; Electron E2E; zero renderer errors. Re-run the gate after code changes and retain the current run's log rather than presenting an older pass as new.

## USER manual check

- [ ] USER login reaches Personal Workspace.
- [ ] Only ordinary workspace functions are visible; no risk score, open-alert count, detection feed, or admin controls.
- [ ] Preview synthetic text, spreadsheet/document, and archive artifacts where prepared.
- [ ] Search/filter the workspace.
- [ ] Open synthetic resources until the prepared scenario switches the session to DECEPTION.
- [ ] Public catalog remains 17 stable entries; content changes through the same public identifiers.
- [ ] USER responses do not expose internal NORMAL/DECOY markers or internal backing IDs.
- [ ] USER cannot access Security Investigation, Security Center, or administration APIs.

## ADMIN manual check

- [ ] Admin password login completes the TOTP authenticator flow.
- [ ] Command Center displays current security posture and alerts.
- [ ] Session Monitor displays sessions for investigation.
- [ ] Security Center shows detection evidence and alerts.
- [ ] Security Investigation shows timeline, source IP, outcome/action, session, related alerts, and recent sessions.
- [ ] Search/filter works on the investigation view.
- [ ] The demo ADMIN login is visible as an event, but the password is not rendered.
- [ ] Administration is accessible only from an eligible LOW-risk, NORMAL ADMIN session.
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
