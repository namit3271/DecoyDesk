# DecoyDesk Release Notes

## v1.0.0

This release represents the competition-ready DecoyDesk milestone after Macros 21-30.

### Included

- Jest + Supertest regression suite
- API security hardening with Helmet and rate limiting
- Request validation and safe production secret configuration
- Secure Electron desktop shell
- Competition dashboard polish
- Guided full attack-chain simulator
- JSON incident report and CSV evidence export
- SQLite runtime reliability improvements
- Architecture and judge demo documentation
- Full-stack acceptance gate
- One-command demo launcher

## Verification

The final acceptance gate validates:

- 2 Jest suites
- 10 Jest tests
- 15 scenario smoke scripts
- frontend lint
- production frontend build
- Electron syntax
- backend health and SQLite readiness

Run:

```powershell
Set-Location D:\DecoyDesk
node tools\decoydesk-acceptance.js
```

## Judge demo

Run:

```powershell
Set-Location D:\DecoyDesk
powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1
```

The launcher builds the React client, starts the local backend, verifies health, and opens the compiled client in the secure Electron shell.

## Safety

DecoyDesk remains simulation-only. Its workspaces, assets and MITRE mappings are synthetic educational analogues and it does not perform real attacker techniques or modify real operating-system files.
