# DecoyDesk Security Baseline

## What this project demonstrates

DecoyDesk is a **defensive cyber-deception and security-monitoring training platform**. It demonstrates identity checks, role-based authorization, risk-adaptive controls, synthetic decoy interaction, event collection, detection rules, evidence review and audit records. The workspace and attack scenarios are synthetic; the app does not exploit real machines, collect real credentials or modify real operating-system files.

This document records implemented controls and the boundary between a classroom-ready security demo and a service that is safe to deploy with real business data.

## Trust boundaries and threat model

| Boundary / threat                 | Example                                                           | Current control                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity abuse                    | Repeated password guesses                                         | bcrypt password hashes, bounded credential lengths, dedicated auth rate limit, general API rate limit, failed-login evidence                                   |
| Stolen/replayed session           | Use a token after logout or session expiry                        | Server-side active-session lookup, account status check, idle timeout, explicit HS256 allowlist, issuer/audience validation                                    |
| Privilege escalation              | USER calls an admin endpoint directly                             | Server-side role authorization; admin mutations require an active LOW-risk NORMAL session                                                                      |
| Content-access path bypass        | A caller uses a direct preview/open API instead of the visible UI | Open and direct preview use the same synchronous event/detection/risk/policy service; ADMIN governance preview requires a trusted LOW-risk NORMAL session      |
| Bulk download behaviour           | A session downloads multiple assets rapidly                       | Per-session download rate limit, synchronous detection/risk/policy evaluation, decoy-variant delivery after DECEPTION transition, and audited policy decisions |
| Admin account takeover            | Password alone is stolen                                          | Admin MFA with six-digit TOTP challenge, expiring one-use challenge, encrypted TOTP secret, replay-step prevention                                             |
| Browser-origin abuse              | A hostile web page calls the local API                            | Explicit CORS allowlist; packaged app uses a same-origin custom protocol and a loopback-only API proxy                                                         |
| Renderer navigation abuse         | A lookalike URL starts with the allowed development URL           | Parsed protocol/hostname/port checks; popup navigation denied; packaged builds do not expose a remote-debugging port                                           |
| Sensitive data disclosure         | Browser or intermediary reuses a cached session/file response     | Helmet security headers, no-store response headers, bounded JSON body, generic API errors                                                                      |
| Detection evasion / investigation | Suspicious actions need review                                    | Structured synthetic events, risk/policy records, alert and audit views; detections are evidence, not proof of attacker identity                               |

## Implemented baseline

- **Authentication:** bcrypt password storage; credential validation; a dummy bcrypt comparison for unknown or inactive usernames to reduce user-enumeration timing differences; tighter rate limiting on sign-in and MFA routes.
- **Session authorization:** short-lived signed JWTs are explicitly restricted to HS256 with the expected issuer and audience. Protected requests also validate the live database session, role, account state and idle timeout.
- **Admin MFA:** TOTP enrollment and verification; one-use expiring challenge; authenticator secrets encrypted with AES-256-GCM; previously used TOTP steps cannot be replayed.
- **Adaptive control:** suspicious/high-risk admin sessions remain observable but high-impact administrative mutations are blocked until a LOW-risk NORMAL session is used.
- **Desktop boundary:** Electron context isolation, sandboxing, Node integration disabled, web security enabled, external popups denied, navigation origin validated and browser permissions denied by default.
- **API hardening:** Helmet, no-store cache headers, a response request ID, JSON body-size limit, CORS allowlist, unknown-route JSON response and global/auth rate limits.
- **Content access enforcement:** POST open and direct GET preview both record an ASSET_VIEW event, synchronously run detection/risk/policy evaluation, re-read the session, then return the final NORMAL/DECOY variant or fail closed. This applies to USER and ADMIN workspace routes; no paired decoy means no NORMAL fallback.
- **ADMIN governance preview:** inspecting a synthetic asset from Administration requires an active LOW-risk NORMAL ADMIN session. High-risk ADMIN sessions retain monitoring and investigation access but cannot use this endpoint to retrieve NORMAL content.
- **Download policy enforcement:** downloads are limited per authenticated session; each download event runs through detection, risk and policy evaluation before the response artifact is generated. In MONITORED mode, HIGH/CRITICAL sensitivity downloads are denied before content is returned, and a recent DOWNLOAD_BURST detection blocks subsequent exports; lower-sensitivity files remain available when no bulk-download pattern has fired. If the resulting session mode is DECEPTION, the route serves the paired synthetic decoy for either role and fails closed if that decoy is unavailable. HIGH/CRITICAL risk outside DECEPTION also fails closed. The requested/delivered variant and policy decision are audited.
- **Scenario outcome scorecard:** controlled simulation runs persist objective checks for expected detection, risk assessment, policy response, alert linkage and safe synthetic evidence. This is a workflow consistency check, not a human-skill grade or a real-world detection guarantee.
- **Synthetic workspace:** decoy and normal assets are application-generated training artifacts and are not written into arbitrary real user folders.

## Production configuration

Before running the backend with `NODE_ENV=production`, configure all of the following as **unique, high-entropy secrets** of at least 32 characters in the process environment or secret manager:

- `JWT_SECRET`
- `TOTP_ENCRYPTION_KEY` — keep it stable and back it up securely; changing it makes existing encrypted MFA secrets unreadable.
- `ADMIN_MFA_SETUP_KEY` — treat as a one-time/bootstrap credential and rotate it after administrator enrollment is complete.

Do not commit `server/.env`, database files, tokens or generated logs. Do not set wildcard CORS. Keep the desktop API bound to loopback; a network-hosted deployment needs TLS termination, a deliberate host/origin allowlist, network policy and a production session/token strategy. The in-memory rate limiter is suitable for one local desktop process, not a horizontally scaled multi-instance service.

## Known limitations — do not overclaim production readiness

- This is a security-focused educational build, **not an independently penetration-tested or production-certified product**.
- Local users with filesystem access can inspect or modify the SQLite database and local application files; database-at-rest encryption and tamper-evident remote audit storage are not implemented.
- The workspace contains synthetic training resources, not real organisation documents. Per-document business ACLs, enterprise DLP and endpoint controls are not implemented; after an ordinary plaintext copy reaches a client, the server cannot recall it.
- Detection is rule-based and threshold-driven. The first requests before a multi-event burst reaches its threshold may already have been delivered; repeated activity may also be missed if it falls outside configured correlation windows. A recorded alert is a signal for investigation, not proof of malicious intent.
- The API rate limiter is process-local; multi-instance deployment needs a shared store and per-account abuse controls.
- Code signing, signed auto-updates, packaged-installer verification, backup/restore drills, operational alerting and a formal incident-response process still need deployment work.
- MFA currently protects the administrator flow; production identity policy for every role should be decided before real organizational use.
- Test passes validate code behavior, not the security of the host operating system, account credentials, package supply chain or deployment environment.

## Verification

Run from the repository root:

```powershell
node --test tools/electron-navigation-security.test.cjs
node tools/decoydesk-acceptance.js
```

Run backend integration tests and the client checks as recorded in the root README. Re-run the full gates after changing authentication, session, Electron or role-policy code.
