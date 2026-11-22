# Runners

The build fleet: the pools jobs are routed to, the machines in them, how busy they are and what they cost. This is where you see why jobs are queueing and change the capacity that fixes it.

The page is for the platform team that operates the runners and pays for them.

## Where to find it

- Sidebar: CI/CD > Runners.
- Route: `/cicd/runners`.
- Query parameters: `?pool=<pool-id>` opens the pool sheet, `?runner=<rnr-id>` opens the runner sheet.
- Files: route `app/(app)/cicd/runners/page.tsx` (with `loading.tsx`), UI `features/cicd/runners/*`, fleet operations `features/cicd/runners/fleet.ts`, data `lib/data/cicd-runners.ts`.

## What is on the page

### Stat cards

| Card | Value | Hint |
| --- | --- | --- |
| Online | Online runners out of all | Offline and provisioning |
| Busy now | Runners executing a job | Share of online runners |
| Queued jobs | Jobs waiting for a runner | The pool with the longest queue |
| Queue wait, 24h | Median wait | p95 |
| Utilization, 24h | Busy share of online time, with a sparkline | |
| Spend, 24h | Build-minute cost | The pool with the largest share |

### Pools board

One row per pool: name, kind (Hosted, Kubernetes autoscaled, Self-hosted), labels, image and machine size; a capacity grid where every runner is a cell and autoscaling headroom shows as dashed slots; utilization and queue wait over 24 hours with peak and p95; spend and the rate per minute. Cells keep machine order so they do not move under the pointer. Hovering a busy cell shows its job with a link to the run; clicking a cell opens the runner.

### Load

One pool selector drives two charts: queue depth and wait time as two aligned panels, and a 7 by 24 utilization heatmap with the peak hour and "now" marked.

### Runner table

Name and address, pool, status, current job, agent version with an Outdated flag, and last seen. Facets: Pool, Status, Agent.

### Runner sheet and pool sheet

The runner sheet shows the current job, machine details and recent jobs. The pool sheet has the autoscaling editor: minimum runners, maximum runners, the queue depth that triggers a scale-up and the idle timeout, with an estimate of average wait, p95 wait and cost per day that recomputes as the sliders move.

## What to check

- **Queued jobs and Queue wait, 24h.** A queue on one pool with idle runners in another is a labelling problem; a queue with every runner busy is a capacity problem.
- **Peak utilization on the board.** A pool that peaks above 90% will queue at its busy hour; the heatmap shows when that is.
- **Offline runners.** Each is capacity you are counting on and do not have.
- **Outdated agents.** Update them before the provider stops accepting the old version.
- **Spend, 24h by pool.** GPU and large machines dominate; check they run the jobs that need them.
- **The autoscaling estimate before saving.** Lowering the maximum saves money and raises the p95 wait; the sheet shows both.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Drain / Cancel drain | Row menu, runner sheet | The runner finishes its job, takes no new one, then goes offline; Cancel drain puts it back |
| Pause / Resume | Row menu, runner sheet | Takes an idle runner out of scheduling and puts it back |
| Restart | Row menu, runner sheet | Brief provisioning state, then idle |
| Update agent | Row menu, runner sheet | Sets the agent to the current version |
| Remove | Row menu, runner sheet | Confirmation dialog. Removing a runner that holds a job is blocked until "force" is ticked, which cancels its run through the engine |
| Register runner | Toolbar | Dialog with a sample registration command (clearly labelled as a sample); the new runner goes Provisioning, then Idle |
| Edit autoscaling | Pool sheet | Saves the scaling settings to the pool; the board reads "scales N to M" |

All of these append `cicd.runner.*` audit events. Local-only behaviour to know about: the engine has no runner-management functions, so these operations patch the runner store from `fleet.ts` and only move runners between states the engine never schedules onto. Pause is stored as `Offline` in the shared store (the status type has no Paused value) and labelled Paused on this page only. Turning autoscaling on is offered for Hosted and Kubernetes pools. The estimate replays the pool's seeded 24-hour series; its cost per day counts online runner time while the board's spend counts busy minutes, and the sheet says so.

## Reading the data

- **Runner status:** `Idle`, `Busy`, `Draining`, `Provisioning`, `Offline`.
- **Utilization** is busy time over online time.
- **Queue wait** is the time a job spends between being ready and getting a runner.
- The table sorts by name by default, so rows do not jump while the engine changes runner states; use the Status facet to see busy runners first.

## How the data gets here

`lib/data/cicd-runners.ts` seeds 5 pools and 23 runners (`createRng(8861)`), a 24-hour series per pool and the weekly heatmap. The engine assigns queued jobs to idle runners whose pool matches the job's `runs-on` label and frees them when the job ends, so starting a run on Pipelines lights up cells here.

To wire a backend: read runners and their status from your CI provider's runner API, queue and utilization series from your metrics store, and replace the functions in `features/cicd/runners/fleet.ts` with API calls.

## Related pages

- [Runs](runs.md): the job a runner is executing; a job's panel links to its runner.
- [Pipelines](pipelines.md): job definitions and the labels that route them to a pool.
- [Overview](overview.md): runner saturation per pool and offline runners in the attention list.
