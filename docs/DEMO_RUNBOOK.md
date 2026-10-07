# DecoyDesk Judge Demo Runbook

## Before the demo

1. Start the backend on port 5000.
2. Start the React client or Electron shell.
3. Create or use an ADMIN demo account.
4. Confirm the dashboard shows the backend as online.

## Recommended 4-minute story

### Step 1 — Authenticate

Log in and point out:

- authenticated user and role
- unique session ID
- initial risk score and level
- normal workspace mode

Explain that a valid password alone does not prove the session is legitimate.

### Step 2 — Start the full attack chain

Open **Security Tools** and choose **Run full attack chain**.

The guided sequence performs:

1. Suspicious burst of synthetic sensitive-asset views.
2. Detection and risk update.
3. Automatic policy transition to DECEPTION.
4. Synthetic decoy interaction.

### Step 3 — Show evidence

Move through:

- Dashboard: risk timeline and alert
- Replay: chronological event story
- Investigation: correlated events and detections
- MITRE panel: educational technique mapping

### Step 4 — Explain the decision loop

Say:

> User activity creates evidence. Evidence is evaluated by detection rules. Detections change session risk. The policy engine chooses the response mode.

### Step 5 — Prove safety

Open a synthetic asset and show the safety note. Explain that DecoyDesk does not modify real operating-system files.

## Strong viva questions

**Why separate detection and risk?**

A detection is one suspicious finding. Risk is the accumulated session-level assessment used for policy decisions.

**Why separate role and risk?**

RBAC answers what a user is allowed to do. Risk answers how suspicious the current session looks.

**Why a session ID?**

One account can create multiple sessions; session-level evidence must not be mixed together.

**Why correlation?**

A single unusual event can be legitimate. A pattern over time provides stronger evidence.

**Is the MITRE attack real?**

No. The mapping is an educational analogue driven by synthetic session events.

## Safety boundary

No real credential harvesting, exploitation, OS-level deception or malicious execution is performed by the project.
