# DecoyDesk Submission and Release Notes — 27 November 2026

## Current product position

DecoyDesk is a local, controlled cyber-deception and SOC-workflow learning lab for students, instructors and junior SOC trainees. It is an application-level training simulation using synthetic users, files, events and controlled scenarios. It is not an EDR, network IDS/IPS, enterprise DLP product, production SOC platform or penetration-testing tool. The detection engine is rule-based, not machine learning. See `PRODUCT_POSITIONING.md` for the intended use case and validation plan.

## Implemented capabilities

- Two-role authorization model: `USER` and `ADMIN`. Legacy `ANALYST` records are migrated to `ADMIN`; analyst-named routes are module naming, not a third role.
- 17 stable public USER file entries backed by paired synthetic NORMAL/DECOY artifacts. User responses suppress internal workspace IDs and deception markers.
- Unified policy evaluation for `POST /api/workspace/assets/:assetId/open` and direct `GET /api/workspace/assets/:assetId` preview requests. Both record view events, run detection/risk/policy synchronously, re-read the session and return only the permitted NORMAL/DECOY variant or fail closed.
- Download enforcement runs detection/risk/policy before creating the response artifact. DECEPTION delivers the paired synthetic decoy to either role or fails closed if no decoy is available. MONITORED blocks HIGH/CRITICAL sensitivity downloads and subsequent exports after a recent download-burst finding.
- ADMIN synthetic-asset governance preview requires an active LOW-risk NORMAL administrator session. High-risk ADMIN sessions retain read-only monitoring and investigation access.
- ADMIN TOTP MFA, server-side RBAC, trusted-session requirements for high-impact governance actions, signed-token issuer/audience validation, rate limits, and Electron navigation/permission hardening.
- Session-scoped event collection, rule-based detections, risk/policy transitions, alerts, explainable evidence, investigation timeline, MITRE simulation mapping, and alert review outcomes.
- Isolated synthetic USER simulation sessions and persistent Scenario Outcome Scorecards (detection 30, risk 20, policy 25, alert linkage 15, safe synthetic evidence 10). Scorecards measure simulation-engine consistency, not human skill.

## Latest verified acceptance gate

Executed on 27 November 2026 with a disposable database under `.audit-temp`:

- Backend Jest: **16 suites passed, 73 tests passed**.
- API smoke scenarios: **15/15 passed**.
- Frontend ESLint: **PASS**.
- Vite production build: **PASS** (92 modules).
- Electron navigation-security tests: **2/2 passed**; Electron syntax checks: **PASS**.
- Deep audit: **PASS**.
- Electron E2E: **PASS**, including USER deception, Admin dashboard, simulation evidence and scorecard, alert review, Security Investigation, Admin asset preview, and light/dark theme checks.
- Renderer errors: **0**.
- Final result: `ACCEPTANCE_GATE=PASS`.

The live demo database was not used as an automated test write target. Re-run the acceptance gate after any further code changes; a previous pass is not evidence for a later untested change.

## Start the desktop demo

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1
```

The launcher builds the production client, starts the local backend, checks health, and opens Electron using the `decoydesk://app` origin.

## Create a clean source submission ZIP

```powershell
Set-Location D:\DecoyDesk
powershell -ExecutionPolicy Bypass -File tools\create-submission.ps1
```

The packager verifies that the archive includes `server/.env.example` and `database/schema.sql`, and excludes secrets, SQLite databases, dependencies, build outputs, logs, E2E profiles and scratch databases. The result is a source ZIP, not a signed installer. Install dependencies on the target machine with `npm ci` in both `server/` and `client/`.

## Remaining limitations — do not overclaim

- The workspace uses synthetic training resources. Arbitrary Windows documents and folders are not monitored or modified.
- Detection is deterministic and rule-based. Thresholds and windows can be evaded; the first requests before a burst threshold is reached may already have been delivered.
- A plaintext response already received by a client cannot be recalled. This is not enterprise DLP, EDR or network IDS/IPS.
- Local SQLite files and audit records can be modified by a person with local filesystem access. Database-at-rest encryption and tamper-evident remote audit storage are not implemented.
- Rate limiting is process-local and not suitable for multi-instance deployments without a shared store.
- The project has not been independently penetration-tested or production-certified. Code signing, signed updates, backup/restore drills, deployment operations and formal incident response are outside this classroom demo.
- A passing test suite validates the exercised code paths; it does not certify the host OS, credentials, supply chain or deployment environment.

## Submission safety

Never include `server/.env`, `client/.env`, access tokens, MFA bootstrap keys, live SQLite databases or personal documents in the submission. Preserve the current live demo DB; run tests against disposable databases only.
