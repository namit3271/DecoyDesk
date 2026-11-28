# DecoyDesk Architecture

## Desktop origin and API boundary

The packaged Electron renderer is loaded through the secure `decoydesk://app` custom protocol rather than the opaque `file://` origin. Renderer `/api/*` requests are proxied by the Electron main process to a fixed loopback API origin; the proxy strips browser-origin and hop-by-hop headers and cannot target remote hosts. This avoids an opaque-origin CORS failure without opening the API to arbitrary websites. The Express server binds to `127.0.0.1` by default, so the local desktop API is not exposed to the LAN. Extra browser origins must be configured through `CORS_ORIGINS`; production configuration rejects a wildcard origin. CORS is not authorization: every protected API route still validates the server-side session and role. A remote deployment would be a separate configuration using a reverse proxy for TLS and network policy, not the default desktop setup.

## 1. Authentication

The login layer verifies supplied credentials and creates a unique session. Authentication does not decide whether a session is trustworthy.

## 2. Initial risk assessment

The session risk is used by the system, not exposed to normal workspace users. Five recent failed password attempts are treated as strong credential-abuse context and can push the next valid session into HIGH risk. A changed login context can also raise risk.

## 3. Role and privilege boundary

Role determines what a user is permitted to do. Risk determines how much the current session is trusted.

An ADMIN remains ADMIN even when risk increases. However, administrative control-plane actions require a LOW-risk NORMAL session. This demonstrates adaptive access control without pretending that a stolen valid password can be identified with certainty.

At session creation, DecoyDesk considers contextual signals such as recent failed logins, local versus non-local context and missing client information. The result is stored as an initial risk assessment.

## 4. Workspace

A session receives a normal or decoy-capable synthetic workspace. Assets are application-level records backed by the SQLite database.

## 5. Event collection

User and simulator activity becomes structured events such as:

- ASSET_VIEW
- ASSET_DOWNLOAD
- ASSET_SEARCH
- WORKSPACE_OPEN
- USER_ACTION

Each event stores source, action, session, optional asset and timestamp.

## 6. Detection engine

Rules inspect recent events. Current examples include sensitive-asset bursts, decoy interaction and configurable COUNT_EVENTS rules.

A detection is evidence of suspicious behaviour. It is not itself a final attacker verdict.

## 7. Risk engine

Detection impact is applied to the session score. Current levels are:

- LOW: below 30
- MEDIUM: 30-59
- HIGH: 60-79
- CRITICAL: 80-100

The score is clamped to 0-100 and every continuous update is stored.

## 8. Policy engine

Risk level drives policy selection:

- LOW -> NORMAL
- MEDIUM -> MONITORED
- HIGH -> DECEPTION
- CRITICAL -> DECEPTION

Policy changes are written to the audit trail.

## 9. Response and monitoring

The workspace responds to the selected mode. Dashboard, replay, investigation, alerts and MITRE mapping expose the same session evidence through different analyst views.

## 10. Content access and policy enforcement

All content-returning workspace routes must evaluate the current session policy before returning preview or file content.

### 10.1 Open and direct preview

The POST open route and direct GET preview route use the same `workspaceAccessService`:

1. Resolve the asset that is visible in the session's current workspace.
2. Record an `ASSET_VIEW` event and synchronously run detection, risk and policy evaluation.
3. Re-read the session after the event pipeline.
4. If the final mode is DECEPTION, resolve the paired active DECOY artifact for both ADMIN and USER roles.
5. If the pair is missing, the session is no longer active, or HIGH/CRITICAL risk is inconsistent with the response mode, deny the request and audit the decision.
6. Only then generate and return the preview. USER responses suppress internal workspace identifiers and deception markers.

This prevents the direct preview API from returning content without generating event evidence and fixes the same-request transition case where an ADMIN open action could previously receive the original NORMAL copy after the session changed to DECEPTION.

### 10.2 Download

A download request passes authentication, per-session rate limiting and current-workspace asset resolution before it can produce a file artifact. The download event is processed synchronously through detection, risk evaluation and policy selection before the response payload is generated.

The route re-reads the active session after that pipeline. If the final mode is DECEPTION, it resolves the paired synthetic decoy asset for both ADMIN and USER sessions. If no active decoy counterpart exists, the request is denied and the policy block is audited; it never falls back to the original NORMAL asset. In MONITORED mode, HIGH and CRITICAL sensitivity downloads are denied, and a recent DOWNLOAD_BURST detection blocks subsequent file exports; lower-sensitivity downloads remain available for ordinary monitored operation. A HIGH/CRITICAL risk session outside DECEPTION is also denied as a policy mismatch.

The default download limiter allows 30 requests per authenticated session in five minutes and can be configured through `ASSET_DOWNLOAD_LIMIT_PER_5_MINUTES`. Download decisions record the requested/delivered asset variants, risk context and source IP in the audit trail.

### 10.3 Administrator governance preview

The separate ADMIN asset-governance preview can inspect NORMAL and DECOY synthetic variants only from an active LOW-risk NORMAL administrator session. High-risk ADMIN users retain access to monitoring and investigation, but cannot use the governance preview as an alternate path to retrieve NORMAL asset content.

### 10.4 Remaining content-access boundary

This is risk-adaptive delivery of synthetic application resources, not enterprise DLP. The first requests that occur before a multi-event burst reaches its configured threshold may already have been delivered. The platform cannot revoke an ordinary plaintext copy after the response has reached a client, and it does not monitor arbitrary host files.

## 11. Safety model

All behaviours are educational analogues. The MITRE mapping explicitly marks simulations as simulation-only, and the workspace never writes to the real Windows filesystem.
