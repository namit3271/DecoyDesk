# DecoyDesk Demo Evidence

This folder links the existing UI captures used to prepare the submission. The general workspace/admin captures were recorded on 14–15 October 2026; the Security Investigation capture was verified on 15 October. Screenshots demonstrate UI state, not proof of a complete security guarantee.

## ADMIN Command Center

![ADMIN Command Center](demo-screenshots/admin-command-center.png)

## ADMIN Security Center

![ADMIN Security Center](demo-screenshots/admin-security-center.png)

## ADMIN Security Investigation

![ADMIN Security Investigation](demo-screenshots/admin-security-investigation.png)

This is the most relevant screenshot for the login/audit correlation and investigation portion of the demo.

## USER synthetic file preview

![USER synthetic file preview](demo-screenshots/user-file-preview.png)

## USER workspace after deception

![USER workspace after deception](demo-screenshots/user-workspace-after-deception.png)

## Administration — light mode

![Administration light mode](demo-screenshots/admin-console-light.png)

## Administration — dark mode

![Administration dark mode](demo-screenshots/admin-console-dark.png)

## Evidence notes

- The E2E screenshot artifacts were copied into this folder so they can be reviewed without digging through test output directories.
- The admin Security Investigation E2E checks search, timeline, source IP, outcome/action, session, related alerts, recent sessions, authenticated-account evidence, and non-rendering of the test password.
- Re-capture images if UI layout changes before a later submission. Never include passwords, .env values, MFA bootstrap keys, or tokens in screenshots.
- Latest recorded Step 6 gate: 11 Jest suites / 55 tests, 15 smoke checks, lint/build and Electron/deep-audit checks passed; Electron E2E reported zero renderer errors.
