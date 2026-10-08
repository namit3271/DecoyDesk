# DecoyDesk Competition QA Checklist

## Clean Demo State

Before a final competition rehearsal:

```powershell
Set-Location D:\DecoyDesk
node tools\reset-demo-state.cjs
```

Expected result:

DEMO_RESET=PASS

## Automated Gate

From D:\DecoyDesk:

node tools\\decoydesk-acceptance.js

Expected final result:

ACCEPTANCE_GATE=PASS

The master gate covers backend readiness, 24 Jest tests, all 15 smoke scenarios, frontend lint/build, Electron syntax, the deep workflow audit and the three-role Electron E2E.

## Manual USER Check

1. Login as USER.
2. Confirm only My Dashboard, My Workspace and Security Guide are visible.
3. Open a spreadsheet and verify the preview renders.
4. Open a PDF, text file and archive and verify each preview type.
5. Search for Payroll and confirm results update.
6. Use folder and file-type filters.
7. Download a synthetic copy and confirm it is clearly marked synthetic.
8. Open five different sensitive resources quickly.
9. Confirm risk rises and policy moves the session to DECEPTION.
10. Verify the workspace changes to the decoy resource set.
11. Use the Internal Access Gateway with arbitrary values.
12. Confirm the portal interaction is recorded while entered values are discarded.
13. Confirm the USER cannot reach analyst/admin screens or APIs.

## Manual ANALYST Check

1. Login as ANALYST.
2. Confirm there is no Administration navigation.
3. Open Session Monitor.
4. Inspect another active session.
5. Open Security Center for the selected session.
6. Review event, detection, alert and risk evidence.
7. Acknowledge an alert.
8. Open Attack Replay and step through the timeline.
9. Open MITRE Mapping for the selected session.
10. Export JSON and CSV evidence.
11. Run Normal Employee, Suspicious Burst, Credential Abuse and Privilege Abuse only against the analyst's own session.
12. Confirm administration actions remain unavailable.

## Manual ADMIN Check

1. Login as ADMIN.
2. Confirm Command Center, Session Monitor and Administration are visible.
3. Create a test USER from Administration.
4. Change another user's role and verify active session context updates.
5. Deactivate another user and verify the next authenticated request is rejected.
6. Create a synthetic DECOY asset.
7. Disable and re-enable that asset.
8. Enable/disable a detection rule.
9. Enable/disable a response policy.
10. Confirm USER/ANALYST cannot access these administrative APIs.
11. Confirm current ADMIN cannot deactivate or change its own role.
12. Confirm actions appear in the audit trail.

## Core Security Story

Login → Initial Risk → Policy → Workspace → Activity → Event → Detection → Risk → Policy → Deception → Alert → Replay → Investigation → Report

## Safety Check

Confirm that the demo uses synthetic accounts, synthetic resources and controlled scenario simulation only.

No real operating-system file modification, credential harvesting, malware execution or real exploitation is performed.
