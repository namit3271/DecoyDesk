# DecoyDesk Role Matrix

DecoyDesk currently has **two account roles**: `USER` and `ADMIN`. The analyst/security-operations module and some `/api/analyst` routes retain their historic names, but `ANALYST` is not a separate current role. Legacy `ANALYST` records are migrated to `ADMIN`.

## USER — Personal Workspace

**Purpose:** use the synthetic workspace and experience policy-driven deception behaviour.

Can:

- Sign in with the account password.
- View the personal dashboard/workspace.
- Search, preview, and download synthetic resources.
- Generate activity evidence through normal workspace actions.
- Experience NORMAL/MONITORED/DECEPTION policy behaviour through the application.
- Use the synthetic Internal Access Gateway where configured.

Cannot:

- View security risk/alert/detection telemetry exposed to ADMIN.
- Investigate other users' sessions.
- Use Security Center or Security Investigation.
- Manage users, rules, policies, or synthetic assets.
- Access admin-only investigation/governance APIs.

## ADMIN — Security Operations & Governance

**Purpose:** monitor the platform, investigate evidence, triage alerts, and govern application resources.

Can:

- View Command Center, Session Monitor, Security Center, and Security Investigation.
- Review session events, risk history, detection evidence, alerts, audit records, and related sessions.
- Search investigation evidence by visible fields.
- Review replay and MITRE simulation mapping.
- Export available incident evidence.
- Manage users, account status, detection rules, response policies, and synthetic assets when the trusted-session requirements are met.
- Review the administrative audit trail.

Protection requirements:

- ADMIN authentication requires password plus a six-digit TOTP authenticator code; no administrator session/JWT is issued until MFA succeeds in the normal flow.
- High-impact administration requires a current trusted ADMIN session with LOW risk and NORMAL mode.
- An administrator cannot deactivate the current account or change its own role.
- High risk restricts administrative control-plane actions without silently changing the account's role.
- ADMIN is allowed to investigate sessions and see telemetry that USER cannot access.

## Role / Risk / Mode are different

- **Role:** which application permissions an account has.
- **Risk:** the current assessment of session behaviour/context.
- **Mode:** the workspace response chosen by policy.

Example: an account can remain `ADMIN` while its session risk increases; the session may lose governance actions until the trusted-session conditions are satisfied.

## Investigation API

`GET /api/admin/security-investigation` is protected by authentication and ADMIN role checks. It returns activity, related alerts, and recent sessions for the admin investigation view. Regression coverage verifies ADMIN success, USER denial, and unauthenticated denial.

## Safety boundary

The ADMIN investigations and MITRE mapping explain synthetic application behaviour. They do not prove attacker identity or execute real-world attack techniques.
