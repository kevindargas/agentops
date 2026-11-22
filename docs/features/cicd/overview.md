# CI/CD Overview

The delivery command center. It answers three questions in reading order: are we shipping (the DORA four keys), is anything stuck or broken right now (in flight, needs attention), and where is the time and money going (throughput, deployment activity, pipeline health, spend).

The page is for the platform lead who owns delivery performance, the on-call engineer who needs to know what is waiting on a person, and engineering managers reading the trend.

## Where to find it

- Sidebar: CI/CD > Overview. The header is `<PageHeader nav="/cicd" />` with the period control as its action.
- Route: `/cicd`.
- Query parameters:
  - `?period=7d|30d|90d`. Default `30d` (the parameter is removed for the default). Every panel reads it.
  - `?approve=<run-id>` opens the approval dialog for a run that is waiting at a gate; closing it clears the parameter.
- Files: route `app/(app)/cicd/page.tsx` (with `loading.tsx`), UI `features/cicd/overview/*`, derived figures in `features/cicd/overview/selectors.ts`, data `lib/data/cicd-metrics.ts`.

## What is on the page

### Delivery performance

Four tiles, one per DORA key, for production deployments in the selected period: deployment frequency, lead time for changes, change failure rate and time to restore. Each shows the value, a tier badge (Low, Medium, High, Elite), a marker placed inside its tier band from the thresholds, a sparkline and the change against the previous window. A line under the tiles states how many production deployments the figures are built from.

### In flight now

Queued, running and waiting runs, newest first. Each row shows the pipeline and run number, version or branch, commit message, stage dots, a progress bar, the current job and a live clock. Waiting runs show the gate, the target environment and how many approvals it has. `Approve` opens the gate dialog; the cross cancels the run after a confirmation; `Run pipeline` starts a run of any enabled pipeline on its default branch.

### Needs attention

A list ranked by risk to production, derived from the stores: runs waiting on approval, failing default branches, degraded or locked environments, active freeze windows, expired or stale secrets, gates that are blocking, critical vulnerabilities in deployed artifacts, flaky tests and offline runners. Every row links to the page and sheet where it is fixed. A severity filter (All, Critical, Warning, Info) carries the counts.

### Throughput and reliability

Run outcomes per day, failure causes (each row links to the Runs list filtered to that category), duration median and p95, and queue wait average and p95.

### Deployment activity

One lane per environment across the period, with a status glyph per deployment, hatched bands for freeze windows, weekend shading and a "now" tick. Markers link to the deployment sheet, lane labels to the environment sheet, freeze bands to the freeze window.

### Pipeline health wall

One tile per pipeline, worst first, with the run history strip, success rate and health badge, and a health filter.

### Spend, tests and capacity

Build minutes and cost (minutes by job kind, costliest pipelines), the top flaky tests with their outcome strips, and runner saturation per pool.

## What to check

### Every day

- **Needs attention, Critical.** A locked production environment or an expired secret is the first thing to clear.
- **In flight now, waiting rows.** A gate waiting for hours holds a release; approve it, reject it with a reason, or find the approver.
- **Pipeline health wall, Failing tiles.** A failing default branch blocks everyone behind it.

### Every week

- **The four keys against the previous window.** A falling deployment frequency with a rising lead time usually means review or approval is the bottleneck, not the build.
- **Failure causes.** A growing share of `Flaky test` or `Infrastructure` is time lost to things that are not the change under test.
- **Duration p95 and queue p95.** Queue time rising with stable duration is a runner capacity problem; see Runners.
- **Costliest pipelines** against how often they succeed.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Change period | Page header | Writes `?period=`; every panel recomputes |
| Approve | In flight row, then the gate dialog | `approveGate` in the engine; the run continues, the row moves from waiting to running and the attention count drops. Appends an audit event |
| Reject | Gate dialog | Requires a reason; `rejectGate` fails the run with a `Policy gate` failure and skips the jobs behind the gate |
| Cancel run | In flight row | Confirmation dialog, then `cancelRun`; runners are freed |
| Run pipeline | In flight header | `startRun` on the pipeline's default branch; the run appears in the list |

## Reading the data

- **Period and retention.** Run and deployment history covers 30 days. At 90d only the DORA tiles cover 90 days; the other panels clamp to 30 and a notice says so. Deltas on run-derived figures are shown at 7d only, where a previous window exists.
- **Tiers.** Deployment frequency: Elite at least daily, High at least weekly, Medium at least monthly. Lead time: under a day, a week, a month. Change failure rate: 5%, 10%, 15% or less. Time to restore: under an hour, a day, a week. Anything worse is Low.
- **Pipeline health** uses the last 7 days; the success rate on the tile uses the page period, so a Healthy badge next to an amber rate is possible. The card description states the window.
- **Time to restore** is carried forward between incidents, so its delta can be large when the previous window had none.

## How the data gets here

`lib/data/cicd-metrics.ts` exports the DORA series and tiering, daily outcome, duration and queue trends, failure breakdown, build minutes and cost. `features/cicd/overview/selectors.ts` derives the attention list, run progress, the pipeline tiles and the marker position inside a tier band from the live stores, so a run you start or a gate you approve moves the page. The heavy panels are memoised on a settled copy of the run list so the once-a-second engine tick re-renders only the in-flight rows.

To wire a backend: compute the four keys in your delivery metrics store and return the same daily series; feed the in-flight list from your CI provider's run events.

## Related pages

- [Runs](runs.md): failure causes and waiting rows link here.
- [Environments](environments.md): deployment markers, lane labels and locked or degraded environments.
- [Controls](controls.md): freeze bands, blocking gates and secrets.
- [Runners](runners.md): saturation per pool and offline runners.
- [Test Insights](test-insights.md): the flaky tests listed under spend.
