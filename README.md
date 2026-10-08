# DecoyDesk

**Interactive Cyber-Deception And Attack Analysis**

DecoyDesk is a controlled cybersecurity learning and demonstration platform built with React, Node.js, Express, SQLite and Electron. It models how suspicious activity can be collected, detected, scored, mapped to policy, and responded to with a synthetic decoy workspace.

## Core pipeline

User Activity -> Event Collection -> Detection Engine -> Risk Engine -> Policy Engine -> Workspace Response -> Continuous Monitoring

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
- `docs/` architecture and demonstration material
- `tools/` project checkpoint automation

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

For desktop mode, keep the backend running, then run:

```powershell
Set-Location D:\DecoyDesk\client
npm run electron
```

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
