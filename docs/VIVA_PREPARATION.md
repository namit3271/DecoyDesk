# DecoyDesk Viva Preparation

## 60-second project introduction

“DecoyDesk is a defensive cyber-deception learning platform built with React, Node.js, Express, SQLite, and Electron. It records synthetic user activity, evaluates detections and risk, applies response policies, and presents evidence to an administrator. Its workspace uses stable public file entries backed by paired synthetic NORMAL and DECOY artifacts. The project demonstrates the security workflow in a controlled simulation; it is not an independently certified production security product.”

## Suggested presentation order

1. USER workspace: open a synthetic file and show the ordinary file view.
2. Deception: explain that the public catalog stays at 17 entries while the server selects the session's backing content.
3. ADMIN operations: open Command Center, Session Monitor, and Security Center.
4. Security Investigation: show login/audit timeline, source IP, outcome/action, session, related alerts, and recent sessions.
5. Administration: explain MFA and the LOW-risk/NORMAL trusted-session requirement.
6. Wrap up with architecture, test evidence, and limitations.

## Common viva questions and answers

### 1. What problem does DecoyDesk solve?

It is a teaching/demo environment for understanding how suspicious activity can become recorded evidence, detections, session risk changes, policy responses, and alerts. It is not claimed to replace an operational SOC stack.

### 2. Why use SQLite instead of a separate database server?

SQLite keeps this local desktop demo easy to set up, portable, and testable without a separate database service. Its trade-offs include limited suitability for high-concurrency, multi-instance production deployments and no database-at-rest encryption in this project.

### 3. Why is the backend responsible for authorization?

Frontend navigation can be hidden or changed by a user. Protected API endpoints must enforce authentication and role checks server-side.

### 4. Why are role, risk, and mode separate?

Role controls permissions; risk expresses the current session assessment; mode is the response chosen by policy. A high-risk ADMIN session can retain its role while high-impact admin actions are blocked.

### 5. What is the difference between a detection and an alert?

A detection is evidence that a defined rule matched. An alert makes a security event visible for review/triage. Neither one proves who performed the activity or their intent.

### 6. How does the suspicious-login correlation rule work?

The rule correlates a successful login with at least five failed logins in the prior 15 minutes from the same source IP, spanning at least three distinct usernames. It records evidence and an audit event, applies the configured risk/policy response, and creates an alert. Source IP visibility depends on the network/proxy setup.

### 7. Why keep 17 file entries instead of visibly showing 34 files?

The public catalog is stable. Each public entry can resolve to its NORMAL or DECOY backing artifact based on the current session mode. This avoids making the switch obvious solely from the list count, while the server still controls which content is served.

### 8. Are the normal and decoy file contents identical?

No. The test suite checks that paired synthetic downloadable artifacts have different backing content while preserving the same public file entry. Public responses should not expose internal backing identifiers or deception markers.

### 9. How is administrator MFA implemented?

The ADMIN flow uses a six-digit time-based one-time password compatible with authenticator apps. Enrollment secrets are encrypted at rest, the login challenge expires and is single-use, and the successful authenticator check is required before the normal admin session is issued.

### 10. What does the Security Investigation page show?

It combines authentication/audit timeline events, source IP, event outcome/action, session context, related alerts, and recent sessions. Its API is admin-only; tests cover ADMIN access and USER/unauthenticated denial. The page avoids rendering the demo password.

### 11. Does the project detect every attacker?

No. It detects configured patterns and records signals visible to the application. Attackers may evade thresholds, logs may not have complete network context, and false positives are possible. It is a defensive educational prototype.

### 12. Does it perform real MITRE ATT&CK techniques or modify real files?

No. MITRE mappings and attack-chain scenarios are simulation-only, using synthetic assets and application events. It does not execute real attacker techniques or write decoy files into arbitrary Windows folders.

### 13. How was the project tested?

The latest verified acceptance run (27 November 2026) passed 16 Jest suites / 73 tests, all 15 API smoke scenarios, frontend lint/build, Electron navigation-security tests (2/2), Electron syntax checks, deep audit, and Electron E2E including the Scenario Outcome Scorecard and Security Investigation UI with zero renderer errors. It used a disposable database rather than the live demo database.

### 14. What are the current limitations?

It is not independently penetration-tested or production-certified. Audit storage and database files remain local; local filesystem access can tamper with them. The in-memory limiter is not suitable for multi-instance production. The detection engine is rule-based and threshold-driven; some requests may be delivered before a burst threshold is reached. Production operation needs separate deployment, operational monitoring, backup/restore, and security review.

### 15. What happens if someone calls the preview API directly instead of using the UI?

The direct GET preview endpoint uses the same workspace access service as the Open action. It records an ASSET_VIEW event, runs detection/risk/policy synchronously, re-reads the session, then returns the permitted NORMAL or DECOY copy. A high-risk policy mismatch or missing decoy pair is blocked before content is returned.

### 16. Can an ADMIN bypass the workspace policy through Administration preview?

No. The synthetic asset-governance preview requires an active LOW-risk NORMAL ADMIN session. High-risk administrators can still monitor, investigate and review alerts, but cannot use the governance preview to fetch NORMAL asset content.

### 17. What does the Scenario Outcome Scorecard measure?

It gives 100 objective points across expected detection (30), risk assessment (20), policy response (25), alert linkage (15), and safe synthetic evidence (10). It checks the scenario engine's configured workflow; it is not an analyst competency grade or a real-world security benchmark.

### 18. Is DecoyDesk an EDR, IDS/IPS or DLP product?

No. It is an application-level cyber-deception and SOC-workflow learning simulation. It does not inspect arbitrary Windows files, observe all network traffic, isolate endpoints or recall plaintext already delivered to a client.

## If the examiner asks you to prove the result

Open `docs/QA_CHECKLIST.md` for manual checks and a safe isolated-database acceptance command. Open `docs/DEMO_EVIDENCE.md` for visual evidence. Never show .env values, passwords, MFA setup keys, or private tokens.
