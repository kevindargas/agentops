# Environments

What is running where, and how a build moves from development to production. The page shows each service's path through its environments, lets you promote, roll back and lock, and collects the deployments waiting on a sign-off.

The page is for engineers shipping a build, the approvers of production deployments, and the on-call engineer who needs to freeze an environment or put the previous version back.

## Where to find it

- Sidebar: CI/CD > Environments.
- Route: `/cicd/environments`.
- Query parameters: `?tab=lanes|deployments|approvals` (default `lanes`), `?env=<env-id>` opens the environment sheet and `?panel=history|protection|secrets|freezes|activity` selects its tab, `?deployment=<dep-id>` opens the deployment sheet, `?status=<deployment status>` preselects the status facet on the Deployments tab.
- Files: route `app/(app)/cicd/environments/page.tsx` (with `loading.tsx`), UI `features/cicd/environments/*`, data `lib/data/cicd-runs.ts`, checks in `features/cicd/engine.ts` (`checkDeployment`).

## What is on the page

### Stat cards

| Card | Value | Hint |
| --- | --- | --- |
| Deployments, 7d | With the change against the previous 7 days | Today and rolling out |
| Success rate, 30d | Succeeded over finished deployments | Failed and rolled back |
| Waiting approval | Deployments waiting on a sign-off | The oldest one |
| Locked environments | Locked out of all environments | Which, and how many are frozen |
| Time to production | Median from build to production | Number of deploys measured |

### Promotion lanes

One card per lane (Agents, Services), one line per service, one stop per environment. Each stop shows the running version, commit, age and who deployed it. The connector between two stops carries the drift ("2 ahead", "in sync", "not yet") and the Promote button. A connector that is rolling out animates; one waiting on approval is amber and ends in the gate diamond. Shadow hangs off the line as a spur with a Mirror action. A locked or frozen environment hatches its whole column and names who locked it or which freeze applies.

### Promote sheet

Source and target, a build picker, digest, signature, SLSA level and open vulnerabilities, the commits included, then a pre-flight checklist in the order the engine checks: lock, freeze window, allowed branch, quarantine, critical vulnerabilities, signature, provenance, change ticket, then approvals and the wait timer. A failing row says what would unblock it. The button is disabled exactly when the engine would refuse. A strategy picker previews the steps (canary steps come from the environment's `CANARY_STEPS` variable), and an optional change request can lift a freeze when the window has an exception for it.

### Environment sheet

Lock and freeze banners, what runs here with Deploy and Roll back per service, and tabs for history, protection rules, secrets, freeze windows and activity. Saved protection rules are honoured by the next pre-flight.

### Deployment sheet

Rollout progress, details, sign-off with Approve and Reject, and "Roll back to this".

### Deployments tab

Cadence per environment (30 daily bars on a shared scale), outcomes per day, and a faceted table of deployments.

### Approvals tab

One card per request: what, where, the checks, sign-off progress and time waiting, with Approve and Reject, plus a list of recent decisions.

## What to check

### Every day

- **Waiting approval.** Approve, reject with a reason, or chase the approver; the tab shows how long each has waited.
- **Locked environments.** A lock has a named owner and a reason. A lock older than the investigation it was for should be lifted.
- **Hatched columns on the lanes.** A freeze on production with promotions queued behind it needs either patience or a change request with an exception.

### Every week

- **Drift on the connectors.** Staging many builds ahead of production is untested inventory; production ahead of staging means someone deployed around the lane.
- **Success rate, 30d and the rolled-back count.** Every rollback should have a follow-up run.
- **Time to production.** A rising median with a stable build time is approval latency.

### Before promoting to production

- Every row in the pre-flight passes.
- The build is the one staging runs, and staging is `Healthy`.
- Strategy is Canary or Blue-green for a production tier unless there is a reason.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Promote / Deploy | Lane connector, environment sheet | Opens the promote sheet, then `startDeployment`. The deployment rolls out, or waits when the environment requires approvals |
| Approve / Reject | Approvals tab, deployment sheet | `approveDeployment` / `rejectDeployment`. Reject requires a reason. Self-approval is refused where the protection rule forbids it |
| Roll back | Environment sheet, deployment sheet | Confirmation dialog with service and target pickers, an impact summary and a required reason, then `rollbackEnvironment`: a new deployment of the earlier version, and the replaced one is marked `Rolled back` |
| Lock / Unlock | Environment column menu, environment sheet | Lock requires a reason; `lockEnvironment` blocks every deployment and holds deploy jobs of running pipelines. Unlock is a confirmation |
| Edit protection | Environment sheet, Protection | Required approvals, approver groups, wait timer, allowed branches, self-approval. Saved to the environment store |
| Mirror | Shadow spur | Deploys the version the stop before the spur runs to the shadow environment |

All of these append `cicd.*` audit events. Local-only behaviour to know about: the wait timer is shown in the pre-flight and the approve dialog but the engine does not hold the rollout for it, and audit events created in the session carry the fixed demo clock.

## Reading the data

- **Tier:** development, staging, shadow, production. Policy gates on Controls are enforced per tier.
- **Health:** `Healthy`, `Degraded`, `Outage`.
- **Deployment status:** `In progress`, `Waiting approval`, `Succeeded`, `Failed`, `Rolled back`, `Canceled`.
- **Strategy:** `Rolling`, `Canary`, `Blue-green`, `Recreate`.
- **Drift** counts container images of the repository between the two builds, the same definition the data layer uses for `commitsIncluded`.

## How the data gets here

`lib/data/cicd-runs.ts` seeds 7 environments in two lanes and 92 deployments, most of them created by CD runs. `checkDeployment` in `features/cicd/engine.ts` is the single place a deployment is allowed or refused; `preflightChecks` in `features/cicd/environments/selectors.ts` renders the same rules row by row. `features/cicd/cross-page.test.ts` pins that a quarantine on Artifacts, a lock, a freeze window and a gate's enforcement on Controls all reach the pre-flight.

To wire a backend: return `CicdEnvironment` and `CicdDeployment` from your deployment system (Argo CD, Spinnaker, GitHub environments), evaluate the pre-flight on the server and return the same rows, and replace the engine calls in `deploy-sheet.tsx`, `dialogs.tsx` and `approvals-tab.tsx`.

## Related pages

- [Controls](controls.md): gates, freeze windows and secrets that the pre-flight reads.
- [Artifacts](artifacts.md): the build being promoted, its findings and quarantine state.
- [Runs](runs.md): the CD run behind a deployment.
- [Overview](overview.md): the deployment activity lanes link here.
- Govern > Deployments: agent releases, their eval gate and canary health. That page governs whether a release may ship; this one ships the build.
