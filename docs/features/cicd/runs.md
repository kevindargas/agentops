# Runs

Every execution of a pipeline: which commit, who or what triggered it, how far it got, what it produced and why it failed. The list is for watching what is in flight and finding a failure; the record is for understanding one run down to the log line.

The page is for the engineer whose build just failed, the approver of a waiting gate, and the on-call engineer following a deployment.

## Where to find it

- Sidebar: CI/CD > Runs. The badge counts runs waiting on an approval (`pendingCicdApprovalCount`).
- Routes:
  - `/cicd/runs`, the list.
  - `/cicd/runs/<run-id>`, the run record (for example `run-48485`). Runs started in the session take one of 30 reserved ids (`run-48507` upward); a run past the reserve has no page, and "Open run" is not offered for it.
- Query parameters on the list: `?view=running|failed|waiting|mine` (saved views), `?status=`, `?pipeline=`, `?branch=`, `?trigger=`, `?category=` (comma-separated facet presets; `category` is the failure category), `?gate=<gate-id>` (runs that policy gate blocked, with a banner naming the gate and a Clear button), `?q=`.
- Query parameters on the record: `?tab=summary|logs|tests|artifacts|deployment|changes|config`, `?job=<run job id>`, `?line=<n>`.
- Files: routes `app/(app)/cicd/runs/page.tsx` and `[id]/page.tsx` (each with `loading.tsx`), UI `features/cicd/runs/*`, data `lib/data/cicd-runs.ts`, `lib/data/cicd-sim.ts`, `lib/data/cicd-logs.ts`.

## What is on the page

### Stat cards (list)

| Card | Value | Hint |
| --- | --- | --- |
| Running now | Runs executing; links to the running view | Jobs on runners |
| Queued | Runs waiting for a runner; links to the Queued facet | Median wait today |
| Success rate, 24h | Succeeded over finished runs, with the change against the 24 hours before | |
| Failed, 24h | With the change against the 24 hours before; links to the failed view | The most common failure category |
| Waiting approval | Runs parked at a gate; links to the waiting view | How long the oldest has waited |

### Runs table

Saved views with counts above a faceted `DataTable`: status glyph, pipeline and run number, stage dots, commit, branch, trigger and actor, live duration and start time. Facets: Status, Pipeline, Branch, Trigger, Failure. A row menu and bulk actions offer Re-run and Cancel. `Run pipeline` in the page header picks a pipeline and opens the same dispatch dialog as the Pipelines page.

### Run record

- **Header:** status and failure badges, attempt switcher, newer and older run buttons, and the actions the state allows (Cancel, Re-run, Re-run failed jobs, Approve, Reject, copy link).
- **Attention banner:** one line for whatever needs a person: a waiting gate, the failure, a deploy held by a lock or a freeze, queued, or canceled.
- **Pipeline graph:** stages and jobs with live status; selecting a job sets `?job=` and opens its log.
- **Summary:** failure analysis (key log lines, likely cause, next step, similar failures, last green run) and a timeline with queue wait, projected bars for jobs still to run, the critical path, a "now" line and compressed gate waits.
- **Jobs and logs:** a job rail (a select on phones), the gate card for manual jobs, and the log viewer: collapsible steps, level colours, search with next and previous, jump to first error, timestamps, wrap, follow tail, copy line, step or all, and download.
- **Tests:** results for the run with the failing and flaky tests, linked to Test Insights.
- **Artifacts:** what the run published, linked to the registry.
- **Deployment:** for CD runs, the target environment, strategy, approvals and any lock or freeze holding it.
- **Changes:** the commit and a file list.
- **Config:** the pipeline definition and the variables the run received.

## What to check

- **Waiting approval card.** The oldest wait is the number that matters; a gate parked overnight is a release that did not ship.
- **Failed view, Failure facet.** `Flaky test` and `Infrastructure` failures are safe to re-run; `Test failure`, `Build error`, `Policy gate` and `Eval gate` are not, and re-running them wastes runner minutes.
- **Failure analysis on a failed run** before opening the log. It names the step, the lines that matter and the last green run of the same pipeline to compare against.
- **Attempt switcher.** A run that passed on attempt 2 passed because of a retry; check the Tests tab for the test that flaked.
- **Deployment tab on a CD run that is not moving.** A lock or a freeze is named there with a link to where it is lifted.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Run pipeline | Page header | Pipeline menu, then the dispatch dialog; `startRun` queues the run at the top of the list |
| Cancel | Row menu, bulk, record header | Confirmation dialog, then `cancelRun`; running jobs are canceled and their runners freed |
| Re-run / Re-run failed jobs | Row menu, bulk, record header | `rerunRun` creates a new run as the next attempt; a failed-only re-run reuses the jobs that passed. The record navigates to the new run |
| Approve | Record header, gate card | Dialog with an optional comment, then `approveGate`; when the required approvals are in, the run continues |
| Reject | Record header, gate card | Dialog requiring a reason, then `rejectGate`; the run fails as `Policy gate` and the jobs behind the gate are skipped |
| Copy link, copy and download log | Record | Real clipboard write and a real `.log` file download |

## Reading the data

- **Run status:** `Queued`, `Running`, `Waiting approval`, `Succeeded`, `Failed`, `Canceled`, `Skipped`.
- **Failure category:** `Test failure`, `Build error`, `Infrastructure`, `Timeout`, `Flaky test`, `Policy gate`, `Eval gate`.
- **Trigger:** push, pull request, tag, schedule, manual, upstream (another pipeline's run).
- **Mine** means you triggered the run or authored the commit.
- **Default job selection.** With no `?job=`, the record selects the failing job, then the waiting gate, then the first running job, so on a live run the selection moves as jobs finish; clicking a job pins it.
- **Config tab** shows the current pipeline definition, not a snapshot from the time of the run, and says so when the pipeline was edited afterwards.
- **Changed files** are derived deterministically from the commit sha; the model has no file list per commit.

## How the data gets here

`lib/data/cicd-runs.ts` seeds 296 runs over 30 days (`createRng(8842)`), including the runs that shipped each agent release in `lib/data/deployments.ts`. `lib/data/cicd-sim.ts` holds the pure run transitions (`instantiateRun`, `advanceRun`, `approveGateTransition`, `rejectGateTransition`, `rerunSpec`); `features/cicd/engine.ts` applies them on a timer and keeps runners, artifacts and deployments consistent. Logs are generated on demand by `getJobLog` in `lib/data/cicd-logs.ts`, seeded per run, job and step, so a log is stable across reloads and grows while its job runs.

To wire a backend: map your CI provider's run, job and step objects to `PipelineRun`, stream job logs into the log viewer instead of `getJobLog`, and replace the engine calls in `features/cicd/runs/run-actions.ts` and `gate-actions.tsx` with API calls.

## Related pages

- [Pipelines](pipelines.md): the definition a run executes.
- [Environments](environments.md): the deployment a CD run creates and the approvals it waits on.
- [Artifacts](artifacts.md): what the run published.
- [Test Insights](test-insights.md): the flaky test behind a retry.
- [Controls](controls.md): the gate that blocked a run; the Blocked column there links back with `?gate=`.
- [Runners](runners.md): the machine a job ran on.
- Govern > Deployments: a CD run that ships an agent release links to the `rel-` record, and the release record links back.
