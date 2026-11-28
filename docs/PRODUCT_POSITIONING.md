# DecoyDesk Product Positioning

## One-line positioning

DecoyDesk is a local, controlled cyber-deception and SOC-workflow learning lab that demonstrates how application-level activity becomes explainable security evidence and risk-adaptive responses.

## Intended users

- Cybersecurity, computer-science and IT students learning defensive monitoring and incident triage.
- Instructors running repeatable, isolated classroom demonstrations.
- Junior SOC trainees practising alert investigation and evidence interpretation.

These are intended users, not a market segment validated through customer research yet.

## Problem hypothesis

A learner can study detection rules and incident-response diagrams without seeing the full operational sequence. Running realistic defensive exercises against real organisational data or production infrastructure is unsafe and expensive for many classrooms.

DecoyDesk tests the hypothesis that a local synthetic workspace can make the event → detection → risk → policy → deception → investigation workflow easier to demonstrate and practise.

## What makes this build distinct

1. **Controlled synthetic workspace:** 17 stable public file entries resolve to paired NORMAL or DECOY backing artifacts. No arbitrary Windows documents are monitored or modified.
2. **Explainable defensive loop:** rule matches retain structured evidence, risk updates, policy transitions, alerts and investigation records.
3. **Risk-adaptive content access:** preview, open and download paths evaluate activity before returning content. DECEPTION delivers a paired decoy copy or fails closed when no safe pair exists.
4. **Isolated scenarios:** an ADMIN can create a separate synthetic USER session and run repeatable normal, suspicious, credential, privilege and decoy-interaction scenarios.
5. **Reviewable outcomes:** analysts can review alerts, while the scenario outcome scorecard checks expected detections, risk updates, policy mode, alert linkage and safe synthetic evidence.

## Scope and non-goals

DecoyDesk is an application-level training simulation. It is not an endpoint detection and response agent, network IDS/IPS, enterprise DLP product, production SOC platform or penetration-testing tool. Its detection engine is deterministic and rule-based, not machine learning. It does not inspect arbitrary local files, capture real credentials, perform real attack techniques, isolate an operating system, or revoke plaintext already delivered to a client.

## How to explain the scorecard

The 100-point scenario outcome scorecard measures five system checks:

| Check                   | Weight |
| ----------------------- | -----: |
| Expected detection      |     30 |
| Risk assessment         |     20 |
| Policy response         |     25 |
| Alert linkage           |     15 |
| Safe synthetic evidence |     10 |

It measures whether the configured simulation pipeline behaved as expected. It does **not** grade a human analyst, prove production security, or measure real-world detection coverage.

## Evidence needed to validate the product hypothesis

Before claiming classroom adoption or improved learning outcomes, run a small supervised pilot with students and instructors. Record setup time, task completion, correct identification of evidence, triage time, repeat-attempt improvement, usability feedback and any confusing or misleading alerts. Report the number of participants and method; do not present a small pilot as statistically conclusive.

## Judge-facing statement

“DecoyDesk is a self-contained cyber-deception learning lab. It lets a learner safely trigger synthetic activity, see how configured rules generate evidence and risk changes, observe the policy-driven workspace response, and inspect the result through an analyst workflow. The demo is deliberately application-scoped rather than claiming enterprise endpoint protection.”
