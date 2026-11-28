# DecoyDesk Demo Runbook

## Purpose

A 4–5 minute walkthrough of the implemented defensive cyber-deception workflow. Use synthetic accounts and synthetic files only. This is a controlled educational simulation, not a production IDS/IPS or a penetration test.

## Before the demo

1. Start the desktop application from the repository root:
   `powershell -ExecutionPolicy Bypass -File tools\start-demo.ps1`
2. Use the prepared demo accounts. Confirm the ADMIN authenticator/TOTP flow is enrolled and available before presenting.
3. Keep the existing demo database. Do not run a demo-reset utility against it immediately before grading unless a separate verified backup exists and a reset is explicitly required.
4. Keep the demo focused: one USER workspace, then ADMIN monitoring/investigation, then administration.

## 4–5 minute walkthrough

### 1. USER workspace — normal-looking files (about 45 seconds)

- Sign in with a prepared USER account.
- Show the Personal Workspace and open a synthetic file preview.
- Point out that the normal user view does not expose risk scores, internal NORMAL/DECOY labels, detections, or alert telemetry.
- The public workspace presents 17 stable file entries. NORMAL and DECOY backing artifacts are paired behind those same public entries; do not describe the UI as displaying 34 files simultaneously.

**Say:** “The visible catalog remains stable. Policy changes which synthetic backing content the server serves for that public file ID.”

### 2. Controlled deception behaviour (about 45 seconds)

- Use a dedicated demo USER account.
- Open the prepared sensitive synthetic resources in the runbook's demo sequence until the session enters DECEPTION mode.
- Show that the same public file names remain visible while the backing content switches to the paired DECOY copy.
- Explain that both the visible Open route and the direct preview API record the view and re-evaluate policy before returning content. If a decoy pair is unavailable, the request is blocked rather than returning NORMAL content.
- Do not use a personal account or real documents for this demonstration.

**Say:** “The behaviour is simulated inside the application. Decoy resources are database-backed training artifacts; the application does not create traps in real Windows folders.”

### 3. ADMIN security operations (about 60 seconds)

- Sign in as ADMIN and complete the required authenticator/TOTP step.
- Open Command Center, Session Monitor, and Security Center.
- Explain the chain: activity → event → detection → risk update → policy decision → workspace response → alert/evidence.
- Run a controlled scenario and show the persistent Scenario Outcome Scorecard: expected detection (30), risk update (20), policy response (25), alert linkage (15), and safe synthetic evidence (10).
- Explain that the scorecard checks scenario-engine consistency; it does not grade a human analyst or prove real-world detection coverage.
- If using **Run full attack chain**, state that it is a controlled synthetic scenario, not a real exploit.

### 4. Security Investigation (about 60 seconds)

- Open **Security Investigation**.
- Show the authentication/audit timeline, source IP, outcome/action, session, related security alerts, and recent sessions.
- Use the search/filter control to locate the demo account or a known event.
- Explain the suspicious-login correlation rule precisely: within a 15-minute window, at least five failed login attempts from one source IP across at least three distinct usernames, followed by a successful login from that same IP, can create detection/audit evidence and an alert.
- The view is admin-only; the backend returns 403 for USER and 401 for unauthenticated access.

**Say:** “This alert indicates a suspicious pattern worth investigating; it does not prove the identity or intent of an attacker.”

### 5. Administration and wrap-up (about 45 seconds)

- Open Administration only from an eligible LOW-risk, NORMAL ADMIN session.
- Show user, detection-rule, response-policy, synthetic-asset, and audit controls without making unnecessary changes during the presentation.
- Mention that high-impact administrative actions are guarded by the trusted-session checks and that ADMIN authentication uses TOTP.

## Architecture sentence to memorise

“Authentication establishes the account session. The event collector stores activity evidence. Detection rules identify patterns. The risk engine adjusts session risk. The policy engine chooses NORMAL, MONITORED, or DECEPTION behaviour. Alerts, replay, and Security Investigation make the evidence reviewable.”

## Do not overclaim

- A detection/alert is a signal, not proof of malicious identity.
- The IP correlation relies on recorded source IP and configured thresholds; proxy/network topology can affect which IP the server observes.
- Tests validate the checked code paths, not the security of the host, credentials, deployment, or supply chain.
- DecoyDesk is not independently penetration-tested or production-certified.
