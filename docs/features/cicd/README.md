# CI/CD

The CI/CD group is the delivery layer of AgentOps: how a commit to an agent or service repository becomes a tested build, a signed artifact and a deployment, and which rules it has to pass on the way. Govern > Deployments decides whether an agent release may go live; CI/CD is the machinery that builds it, proves it and ships it, for the agents and for the services around them.

All eight pages live under `app/(app)/cicd/`, with UI in `features/cicd/<page>/`, shared visuals in `features/cicd/kit/`, deterministic mock data in `lib/data/cicd*.ts` and client state in `features/cicd/store.ts`. A small client-side simulation (`features/cicd/engine.ts`) advances runs and rollouts on an accelerated clock, so a run you start on one page moves through its stages on every other page. Nothing is persisted: a reload returns to the seed. Page headers use `<PageHeader nav=... />`, so eyebrow ("CI/CD"), icon and title come from `config/nav.ts`.

## Pages

| Page | Route | Document | What it is for |
| --- | --- | --- | --- |
| Overview | `/cicd` | [overview.md](overview.md) | DORA four keys, what is in flight, what needs attention, throughput, deployment activity, pipeline health, spend |
| Pipelines | `/cicd/pipelines`, `/cicd/pipelines/<pl-id>` | [pipelines.md](pipelines.md) | Pipeline definitions with stage graph, triggers, variables and settings; manual dispatch; create from a template |
| Runs | `/cicd/runs`, `/cicd/runs/<run-id>` | [runs.md](runs.md) | Every run with its graph, timeline, logs, tests, artifacts and deployment; failure analysis; approve, cancel, re-run |
| Environments | `/cicd/environments` | [environments.md](environments.md) | Promotion lanes, promote and roll back with a pre-flight checklist, deployment history, approvals, locks |
| Artifacts | `/cicd/artifacts` | [artifacts.md](artifacts.md) | Registry with signature, provenance, SBOM and vulnerability findings; quarantine; retention |
| Test Insights | `/cicd/tests` | [test-insights.md](test-insights.md) | Flaky tests, coverage against thresholds, suite duration and slowest tests |
| Runners | `/cicd/runners` | [runners.md](runners.md) | Runner pools and machines, live capacity, queue wait, utilization, autoscaling, spend |
| Controls | `/cicd/controls` | [controls.md](controls.md) | Policy gates by environment tier, secrets and variables, freeze windows, branch protection, compliance posture |

How the pages connect:

- A pipeline (Pipelines) produces runs (Runs). A run takes runners (Runners), publishes artifacts (Artifacts), reports test results (Test Insights) and, for CD pipelines, creates deployments into environments (Environments).
- Controls decides what a run or a deployment is allowed to do. The promote pre-flight on Environments and the engine both call the same `checkDeployment`, so quarantining an artifact, locking an environment, creating a freeze window or changing a gate's enforcement changes the next pre-flight immediately (`features/cicd/cross-page.test.ts` pins this).
- Overview reads all of the above and links each number to the page where it is fixed.
- Every mutation appends a `cicd.*` event to the shared Audit Log (`logCicd` in `features/cicd/engine.ts`, source `cicd`).
- Outside the group: CD runs that ship an agent release carry its `rel-` id, and the release record under Govern > Deployments links back to the run ("Pipeline run" in Details). Production deployments can reference a `CHG` change request, and the sidebar badge on Runs counts runs waiting on an approval.

## Identifiers

Repositories `repo-`, pipelines `pl-`, runs `run-`, environments `env-`, deployments `dep-`, artifacts `art-`, runner pools `pool-`, runners `rnr-`, flaky tests `tst-`, policy gates `gate-`, secrets and variables `sec-`, freeze windows `frz-`. `recordHref()` in `components/shared/record-link.tsx` resolves all of them: `pl-` and `run-` open record pages, the rest open a sheet on their list page.

## The sample estate

10 repositories (five agents, the agent runtime, the eval harness, a web portal, a payments service and platform infrastructure), 16 pipelines (8 CI, 5 CD, one each of Eval, Release and Scheduled), 296 runs over 30 days, 7 environments in two lanes (Agents: Dev, Staging, Shadow, Production US, Production EU; Services: Staging, Production), 92 deployments, 104 artifacts, 5 runner pools with 23 runners, 17 flaky tests, 10 policy gates, 16 secrets and variables and 4 freeze windows. Named situations the pages are written around: `Agents · Production EU` is locked and degraded, the quarter-close freeze is active on `Services · Production`, two CD runs are waiting on a production approval, and one secret has expired.

## The simulation

`features/cicd/engine.ts` is the only writer of run, runner, deployment and environment state. It ticks once a second and advances 12 pipeline-seconds per tick, so a six-minute pipeline finishes in about half a minute. Functions that can be refused (`startRun`, `cancelRun`, `rerunRun`, `approveGate`, `rejectGate`, `startDeployment`, `approveDeployment`, `rejectDeployment`, `rollbackEnvironment`, `lockEnvironment`, `unlockEnvironment`) return `{ ok: true, value }` or `{ ok: false, blocked }` with a typed reason; nothing throws, and `describeBlocked(reason)` gives the sentence the toast shows. See [wiring real data](../../development/wiring-real-data.md#cicd) for what to replace.

## Delivery checklist

Run this before promoting a build to a production environment. Each line names the page and the thing to look at.

- [ ] **Runs:** the build run on the default branch is `Succeeded`, not a retry that passed on a flaky test (attempt switcher in the run header; Tests tab).
- [ ] **Artifacts:** the image is `Signed`, at SLSA level 2 or above, with no open critical findings and nothing quarantined (artifact sheet, Overview and Findings tabs).
- [ ] **Test Insights:** coverage of the repository is above its threshold and no gating test in the affected suite is flaky without an owner.
- [ ] **Controls:** every gate that applies to the production tier reads Enforce, or the exception has an exemption with an expiry. No freeze window covers the environment, or the deployment carries an approved change request.
- [ ] **Environments:** the pre-flight checklist in the promote sheet has no failing row; the environment is unlocked; staging runs the same build and is healthy.
- [ ] **Runners:** the deploy pool has an idle runner; a deployment queued behind a saturated pool is a late deployment.
- [ ] **After the rollout:** the environment's stop on the lane shows the new version and `Healthy`; the Overview deployment lane shows a green marker, and the Audit Log has the `cicd.deployment.*` events with the right human approver.
