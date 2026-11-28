# DecoyDesk

**Controlled Cyber-Deception and SOC Workflow Learning Lab**

DecoyDesk is a controlled cybersecurity learning and demonstration platform built with React, Node.js, Express, SQLite and Electron. It models how suspicious activity can be collected, detected, scored, mapped to policy, and responded to with a synthetic decoy workspace.

## Core pipeline

Authentication -> Initial Risk -> Policy -> Workspace -> User Activity -> Event Collection -> Detection -> Risk -> Policy -> Workspace Response -> Monitoring

## Product scope

DecoyDesk is intended for cybersecurity learners, instructors and junior SOC trainees who need a repeatable, safe demonstration of application-level detection and investigation. Its workspaces, users used by scenarios, events and file contents are synthetic. It does not monitor arbitrary Windows folders or replace EDR, network IDS/IPS or enterprise DLP. See [Product Positioning](docs/PRODUCT_POSITIONING.md) for the intended users, differentiator, validation plan and judge-facing description.

## Role model

- **USER:** sees only a normal-looking workspace and works with synthetic files. Security telemetry is not exposed to the USER API or interface.
- **ADMIN:** uses the security operations views for monitoring, triage, investigation and governance. High-impact administrative controls and synthetic-asset governance preview are available only from an active LOW-risk, NORMAL session. High-risk admins retain read-only monitoring and investigation access.

The account model intentionally has two roles, `USER` and `ADMIN`. The `/api/analyst` path names the monitoring/investigation module; it is not a third identity role. Legacy `ANALYST` records are migrated to `ADMIN`.

A valid password authenticates credentials; it does not by itself prove that the person is the legitimate account owner. Behaviour and session context can raise risk and trigger protective controls.

### Administrator MFA

- ADMIN sign-in requires a Microsoft Authenticator-compatible TOTP code after the password check. No admin session or JWT is issued until MFA succeeds.
- The first login prompts for enrollment. Keep `server/.env` private; `ADMIN_MFA_SETUP_KEY` is a local bootstrap key, while `TOTP_ENCRYPTION_KEY` must remain stable across restarts to decrypt enrolled authenticator secrets.
- In production, set strong unique `JWT_SECRET`, `TOTP_ENCRYPTION_KEY`, and `ADMIN_MFA_SETUP_KEY` values (at least 32 characters) in the server environment. Production startup refuses weak/missing values.
- USER signs in with their account password; ADMIN must complete the configured authenticator flow. The admin light/dark preference is stored locally and is separate from the user workspace preference.

## Security baseline

DecoyDesk includes server-side role enforcement, risk-adaptive admin controls, administrator TOTP MFA, signed-token audience/issuer checks, authentication and API rate limits, correlated suspicious-login alerts, an admin-only Security Investigation timeline, unified policy checks for open/preview/download content routes, isolated scenario outcome scorecards, no-store responses, CORS restrictions, and Electron navigation/permission hardening. The threat model, deployed controls and remaining production gaps are documented in [`docs/SECURITY_BASELINE.md`](docs/SECURITY_BASELINE.md). It is a security-focused educational build, not yet an independently penetration-tested or production-certified product.

## Technology stack

- React.js + Tailwind CSS
- Node.js + Express.js
- SQLite + SQL
- JWT + bcrypt + RBAC
- Winston logging
- Chart.js
- Jest + Supertest
- Electron
- Git + GitHub

## Repository layout

- `client/` React dashboard
- `server/` Express API and security services
- `electron/` secure desktop shell
- `database/` SQLite schema and local demo database
- `docs/` architecture, security baseline, runbook, QA checklist, screenshots, and viva preparation
- `docs/PRODUCT_POSITIONING.md` — intended users, product scope, differentiation and validation plan
- `docs/DEMO_RUNBOOK.md` — recommended 4–5 minute judge walkthrough
- `docs/DEMO_EVIDENCE.md` — verified screenshot index
- `docs/VIVA_PREPARATION.md` — oral-defense questions and answers
- `docs/QA_CHECKLIST.md` — manual checks and isolated-database acceptance command
- `tools/` project checkpoint, acceptance, Electron E2E, and source-submission packaging scripts
- `docs/RELEASE.md` — current release scope, verified gates, submission instructions and limitations

## Reproduce from a clean source package

On the target Windows machine, install dependencies from the lockfiles:

```powershell
Set-Location D:\DecoyDesk\server
npm ci

Set-Location D:\DecoyDesk\client
npm ci
```

The source package excludes private environment files, SQLite data, build outputs, dependency folders, logs, and E2E scratch data. Copy `server/.env.example` to `server/.env` and configure the local secrets before starting an ADMIN demo. Do not copy a live database into a shared submission.

Create a clean source ZIP from the repository root:

```powershell
Set-Location D:\DecoyDesk
powershell -ExecutionPolicy Bypass -File tools\create-submission.ps1
```

The script validates the archive for accidentally included secrets, SQLite databases, and build/test artifacts. It creates a source archive, not a signed installer.

## Run locally

Start the backend:

```powershell
Set-Location D:\DecoyDesk\server
node src/server.js
```

Start the React client in a second terminal:

```powershell
Set-Location D:\DecoyDesk\client
npm run dev
```

Open the Vite URL shown by the terminal.

For the competition desktop demo, run:

```powershell
Set-Location D:\DecoyDesk
powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1
```

The launcher builds the production client, starts the backend, verifies health, and opens the compiled React application inside the secure Electron shell. The packaged renderer uses the `decoydesk://app` custom protocol instead of an opaque `file://` origin, allowing the API to apply an exact CORS origin allowlist. Backend session and role checks remain the actual authorization boundary.

## Quality gates

Master competition/release verification:

```powershell
Set-Location D:\DecoyDesk
node tools/decoydesk-acceptance.js
```

Expected final result:

```text
ACCEPTANCE_GATE=PASS
```

Backend tests:

```powershell
Set-Location D:\DecoyDesk\server
npm test
```

Project checkpoint:

```powershell
Set-Location D:\DecoyDesk
node tools/decoydesk-checkpoint.js --skip-commit
```

## Safety boundary

DecoyDesk uses synthetic accounts, synthetic assets, synthetic audit events and controlled scenario simulation. It does not perform real attacker techniques or modify real operating-system files.

## Demo

For the recommended judge flow, see `docs/DEMO_RUNBOOK.md`.
