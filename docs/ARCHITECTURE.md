# DecoyDesk Architecture

## 1. Authentication

The login layer verifies supplied credentials and creates a unique session. Authentication does not decide whether a session is trustworthy.

## 2. Initial risk assessment

At session creation, DecoyDesk considers contextual signals such as recent failed logins, local versus non-local context and missing client information. The result is stored as an initial risk assessment.

## 3. Workspace

A session receives a normal or decoy-capable synthetic workspace. Assets are application-level records backed by the SQLite database.

## 4. Event collection

User and simulator activity becomes structured events such as:

- ASSET_VIEW
- ASSET_DOWNLOAD
- ASSET_SEARCH
- WORKSPACE_OPEN
- USER_ACTION

Each event stores source, action, session, optional asset and timestamp.

## 5. Detection engine

Rules inspect recent events. Current examples include sensitive-asset bursts, decoy interaction and configurable COUNT_EVENTS rules.

A detection is evidence of suspicious behaviour. It is not itself a final attacker verdict.

## 6. Risk engine

Detection impact is applied to the session score. Current levels are:

- LOW: below 30
- MEDIUM: 30-59
- HIGH: 60-79
- CRITICAL: 80-100

The score is clamped to 0-100 and every continuous update is stored.

## 7. Policy engine

Risk level drives policy selection:

- LOW -> NORMAL
- MEDIUM -> MONITORED
- HIGH -> DECEPTION
- CRITICAL -> DECEPTION

Policy changes are written to the audit trail.

## 8. Response and monitoring

The workspace responds to the selected mode. Dashboard, replay, investigation, alerts and MITRE mapping expose the same session evidence through different analyst views.

## 9. Safety model

All behaviours are educational analogues. The MITRE mapping explicitly marks simulations as simulation-only, and the workspace never writes to the real Windows filesystem.
