# DecoyDesk Judge Demo Runbook

## Recommended 4–5 minute story

### 1. Login

Log in as an ADMIN demo account and point out:

- authenticated user
- role
- unique session ID
- initial risk score
- initial response mode

Explain:

A valid password proves that the supplied credentials are valid. It does not by itself prove that the current session is legitimate.

### 2. Show role separation

Open Command Center and explain that the ADMIN view contains system-wide posture and governance.

For the strongest comparison, also show a USER session and an ANALYST session. Each role has a different dashboard and navigation scope.

### 3. Run the controlled attack story

Open Security Center and run Run full attack chain.

The sequence is:

1. Synthetic sensitive asset burst.
2. Detection finding.
3. Session risk increases.
4. Policy evaluates the new risk.
5. Session enters DECEPTION mode.
6. Synthetic decoy interaction is recorded.

### 4. Show evidence

Open:

- Dashboard — risk timeline and security posture
- Security Center — detections, evidence and alerts
- Attack Replay — chronological event story
- MITRE Mapping — educational technique mapping
- Incident export — JSON/CSV evidence

### 5. Explain the architecture

Use this sentence:

User activity creates evidence. The Event Collector records it. The Detection Engine identifies suspicious patterns. The Risk Engine updates session risk. The Policy Engine decides the response mode. The workspace changes without changing the user's role.

### 6. Show administration

Use the Administration Console to demonstrate:

- user creation
- role management
- account activation/deactivation
- detection-rule management
- policy control
- synthetic decoy-asset management
- audit trail

### Strong viva questions

Why separate role, risk and mode?

Role controls permissions. Risk represents the current session assessment. Mode is the response selected by policy.

Why use synthetic files?

They provide realistic interaction and explainability without exposing real credentials or modifying the operating system.

Why is detection separate from risk?

A detection is evidence of suspicious behaviour. Risk is the accumulated session-level assessment used by policy.

Why use replay?

It reconstructs the sequence of evidence so an analyst can understand how the security decision developed.

Is MITRE ATT&CK actually executed?

No. The mapping is an educational simulation driven by synthetic session behaviour.

## Safety statement

DecoyDesk is an educational/demonstration platform. It does not claim to be a real-time IDS/IPS or malware detector and does not execute real attacker techniques.
