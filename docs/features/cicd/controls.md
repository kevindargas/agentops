# Controls

The rules delivery runs under: which policy gates apply in which environment tier, the secrets and variables pipelines receive, the windows in which nothing may ship, and how each repository's default branch is protected. A posture score at the top says how much of that is in place.

The page is for security, platform and change-management owners, and for auditors who want to see the controls and who changed them.

## Where to find it

- Sidebar: CI/CD > Controls.
- Route: `/cicd/controls`.
- Query parameters: `?tab=gates|secrets|freezes|branches` (default `gates`), `?gate=<gate-id>`, `?secret=<sec-id>`, `?freeze=<frz-id>` and `?repo=<repo-id>` open the matching sheet; a sheet parameter on its own also selects its tab.
- Files: route `app/(app)/cicd/controls/page.tsx` (with `loading.tsx`), UI `features/cicd/controls/*`, data `lib/data/cicd-controls.ts`.

## What is on the page

### Compliance posture

A score out of 100 with category bars (Security, Quality, Compliance, Change) and a ranked list of what is costing points: for example secrets in date, protection applying to administrators, signed commits, gates enforced in production, images signed, images with SLSA 2+ provenance. Each row shows how many items are short and links to where it is fixed. Controls that are fully met are listed underneath.

### Policy gates

A matrix of gate by environment tier (Production, Staging, Shadow, Development). Each cell is the control itself: Enforce, Warn or Off. Columns show the 30-day pass rate, how many runs the gate blocked (linked to the Runs list filtered to that gate) and when it last triggered. A category filter and search sit above. The gate sheet has the rule, recent evaluations, and exemptions you can grant with an expiry and revoke.

The ten gates: no open critical vulnerabilities, no secrets in the diff, signed artifacts only, coverage threshold, eval composite at or above 85, license allowlist, build provenance SLSA 2 or higher, approved change for production, no deployments in a freeze window, and the two-person rule.

### Secrets

A table of secrets and variables with scope (Organization, Repository, Environment), where they are used, rotation age and health. Values are never rendered. Create and edit in a sheet; Rotate and Delete in dialogs, the latter listing the pipelines that would break.

### Freeze windows

A timeline per environment with a 5 or 10 week range and paging, showing active, upcoming and ended windows. Create and edit in a sheet with the environments covered, the reason and exceptions (a change request or a pipeline allowed through). `End now` closes an active window.

### Branch protection

A matrix of repository by rule (required reviews and status checks, plus toggles for signed commits, linear history and whether administrators are included) with in-place toggles and a Protected, Partially protected or Unprotected state. The editor sheet has a status-check picker fed by the repository's pipelines.

## What to check

- **What is costing points,** top row first. The list is ordered by points to recover.
- **Production column of the gates matrix.** Anything that is not Enforce in production is a decision someone should be able to explain. Exemptions should have an expiry and a reason.
- **Blocked column.** A gate that blocks many runs is either catching real problems or is miscalibrated; open the runs to tell which.
- **Secrets: Expired and Expiring.** An expired secret fails the next run that uses it. Stale secrets (not rotated in a long time) are the audit finding.
- **Freeze windows before a release week.** Confirm the upcoming windows cover the right environments and the exceptions are the intended ones.
- **Branch protection: Unprotected and Partially protected repositories,** and whether protection applies to administrators.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Change enforcement | Matrix cell, gate sheet | Tightening applies at once. Loosening production asks for confirmation and states the consequence. The score, the Environments pre-flight and the next run evaluation all read the new value |
| Grant / revoke exemption | Gate sheet | Exempts a repository or pipeline from a gate until an expiry, with a reason |
| Create, edit secret | Secrets toolbar, row | Sheet; the value field is write-only |
| Rotate | Row menu | Dialog; resets the rotation age and clears Expired or Stale |
| Delete secret | Row menu | Confirmation dialog listing the pipelines that reference it |
| Schedule, edit freeze window | Freezes toolbar, timeline | Sheet; writes to the store the engine reads, so deployments into a covered environment are refused from the start time unless an exception applies |
| End now | Freeze sheet | Ends an active window immediately |
| Toggle a branch rule, edit protection | Branch matrix, sheet | Saved to the repository; a save that leaves a default branch unprotected asks for confirmation |

All of these append `cicd.gate.*`, `cicd.secret.*`, `cicd.freeze.*` and repository audit events. Local-only behaviour to know about: ending a freeze early sets its end to the demo clock, so a window created and ended in the same session can show an end before its start.

## Reading the data

- **Enforcement:** `enforce` blocks, `warn` records the result and lets the run continue, `off` does not evaluate.
- **Secret health:** `Valid`, `Expiring`, `Expired`, `Stale`. Variables are always Valid.
- **Freeze status:** `Upcoming`, `Active`, `Ended`, computed against the clock.
- **Posture score** is weighted across branch rules, artifact integrity, secret hygiene and deployment gates (`compliancePosture` in `lib/data/cicd-controls.ts`); the page recomputes it from the stores, so a toggle moves it.

## How the data gets here

`lib/data/cicd-controls.ts` seeds 10 policy gates, 16 secrets and variables and 4 freeze windows, and exports `evaluateGate`, `gateStats`, `secretHealth`, `freezeStatus`, `activeFreezeFor`, `hasFreezeException` and `compliancePosture`. Branch protection lives on each repository in `lib/data/cicd-core.ts`. The engine's `checkDeployment` reads the gate, freeze and artifact stores on every deployment.

To wire a backend: map gates to your policy engine (OPA, Kyverno, provider rulesets), secrets to your secret manager's metadata API (never the values), freeze windows to your change calendar, and branch protection to your Git provider's rules.

## Related pages

- [Environments](environments.md): the pre-flight that applies gates and freeze windows.
- [Runs](runs.md): runs a gate blocked (`/cicd/runs?gate=<gate-id>`).
- [Artifacts](artifacts.md): signature, provenance and findings the artifact gates evaluate.
- [Test Insights](test-insights.md): coverage behind the coverage gate.
- Govern > Schedules & Triggers has its own freeze windows for agent schedules; the windows here apply to CI/CD deployments.
- Govern > Audit Log: every change on this page, filtered with `?source=cicd`.
