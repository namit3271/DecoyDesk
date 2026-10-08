# DecoyDesk Role Matrix

## USER — Personal Workspace

Purpose: interact with the synthetic workspace and understand personal session security.

Can:
- Sign in and receive a session-specific risk context.
- View a personal dashboard.
- Open, search and download synthetic resources.
- Generate workspace telemetry through normal activity.
- Experience the controlled deception workspace when policy changes the session mode.
- Use the synthetic Internal Access Gateway.
- Read the security guide.

Cannot:
- View or investigate another user's session.
- Use analyst simulation controls.
- Replay another session.
- Manage users, rules, policies or synthetic assets.

## ANALYST — Security Operations

Purpose: monitor, triage and investigate suspicious sessions.

Can:
- View the SOC dashboard.
- Monitor sessions across users.
- Select another session as an investigation target.
- Review correlated events, detections, alerts and risk history.
- Acknowledge alerts.
- Terminate another active session.
- Replay a selected session.
- Review MITRE ATT&CK simulation mapping.
- Export incident JSON and CSV evidence.
- Run controlled scenarios against the analyst's own session.

Cannot:
- Create or manage platform accounts.
- Change user roles.
- Enable/disable detection rules.
- Enable/disable response policies.
- Manage synthetic assets.
- Access the Administration Console.

## ADMIN — Governance & Platform Control

Purpose: operate and govern DecoyDesk.

Can:
- Everything required for security-operations visibility.
- Create platform users.
- Change another user's role.
- Activate/deactivate another user's account.
- Create and enable/disable detection rules.
- Enable/disable response policies.
- Create and enable/disable synthetic normal or decoy assets.
- Review the administrative audit trail.
- Investigate and replay selected sessions.
- Export incident reports and evidence.

Protected rules:
- An administrator cannot deactivate the current account.
- An administrator cannot change the current account's role.
- Role changes update active session role context.
- Deactivation invalidates the user's next authenticated request.

## Role / Risk / Mode

These are intentionally separate:

- Role = what the account is allowed to do.
- Risk = how suspicious the current session looks.
- Mode = what the policy engine does with that session.

Example: ADMIN + HIGH risk + DECEPTION mode

The user remains an ADMIN. Risk does not silently change the account's permissions.
