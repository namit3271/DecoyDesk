# DecoyDesk Submission Notes — 15 October 2026

## Implemented capabilities at the submission checkpoint

- Two-role authorization model: `USER` and `ADMIN`. Legacy `ANALYST` accounts are migrated to `ADMIN`; analyst-named API/module paths are legacy module naming, not a third login role.
- Synthetic personal workspace with 17 stable public file entries backed by paired NORMAL/DECOY artifacts; user-facing APIs suppress internal deception metadata.
- Server-side event collection, detection rules, session risk evaluation, response-policy updates, alerts, replay, MITRE simulation mapping, and audit evidence.
- ADMIN TOTP MFA compatible with authenticator apps; high-impact admin mutations require an eligible trusted LOW-risk, NORMAL session.
- Authentication abuse controls including account/IP rate limits and a correlated successful-login-after-IP-spray detection rule.
- Admin-only Security Investigation view with authentication/audit timeline, source IP, outcome/action, session context, related alerts, recent sessions, and search/filter.
- Desktop Electron hardening includes context isolation, sandboxing, navigation restrictions, denied pop-ups/permissions, and a controlled app origin.
- Light/dark administration theme and Electron E2E checks.

## Latest recorded quality gate

The Step 6 regression record reports process exit code 0 and:
- Backend Jest: **11 suites passed, 55 tests passed**.
- Smoke scenarios: **15 passed**.
- Frontend ESLint and production build: PASS.
- Electron navigation-security tests: **2 passed**; Electron syntax checks: PASS.
- Deep audit: PASS.
- Electron E2E: PASS, including the Security Investigation evidence checks and light/dark contrast checks.
- `E2E_RENDERER_ERRORS=0`; `ACCEPTANCE_GATE=PASS`.

Use `docs/QA_CHECKLIST.md` to run a fresh isolated gate. The above is the latest recorded result, not a substitute for rerunning tests after future code changes.

## Start the demo

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1
```

For the full acceptance suite, use the isolated-database command in `docs/QA_CHECKLIST.md`.

## Data and safety boundary

The SQLite demo database is valuable project state. Back it up before manual changes and never use the live demo database as the automated test write target. Keep .env files, tokens, MFA bootstrap keys, and generated test credentials private.

DecoyDesk is an educational/deception simulation. It does not execute real attacker techniques, harvest real credentials, or modify arbitrary real operating-system files. Automated tests and a successful demo do not establish independent penetration-test status or production certification.
