# DecoyDesk Release Notes

## v1.1.0 — Post-Feedback Competition Release

This release supersedes the v1.0.0 milestone with role-aware UX, deeper workspace interaction and stronger validation.

### Product improvements
- Dedicated USER, ANALYST and ADMIN dashboards.
- Role-specific navigation and backend data scope.
- Analyst cross-session investigation, replay, MITRE mapping and reporting.
- Administrative role management, account status control, detection-rule control and policy control.
- Real synthetic file previews for spreadsheets, documents, text and archives.
- Workspace search, folder filtering and file-type filtering.
- Synthetic download flow with ASSET_DOWNLOAD telemetry.
- Interactive controlled deception gateway.
- Dedicated decoy-portal detection evidence.
- Initial-risk-to-initial-policy mode assignment.
- Idempotent workspace-open telemetry.
- Safer active-session handling for deactivated accounts.
- Secure Electron shell and relative production asset loading.
- Competition-focused UI polish.

### Quality
- Jest + Supertest regression suite.
- 24 backend integration tests passing across four Jest suites.
- Three-role Electron E2E passing with USER, ANALYST and ADMIN flows.
- Renderer errors: 0.
- Frontend ESLint: clean.
- Frontend production build: clean.
- Existing smoke suite retained.
- Full acceptance runner available from the repository root.
- Deterministic demo-state reset utility for clean competition runs.

### Run

node tools\decoydesk-acceptance.js

For the desktop demonstration:

powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1

### Safety

DecoyDesk remains a controlled educational/deception simulation. Synthetic workspace assets and synthetic portal interactions are used for analysis. No real operating-system deception, credential collection, exploitation or malware execution is performed.