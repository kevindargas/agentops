/**
 * CI/CD: the pipeline layer under the agent fleet and platform services.
 * Repositories, pipeline definitions, simulated runs with jobs, steps and
 * logs, environments and deployments, artifacts with supply-chain metadata,
 * the runner fleet, test insights, delivery controls and DORA metrics.
 *
 * This file is the single import for the module: client components use
 * `@/lib/data/cicd`, server pages may use the `@/lib/data` barrel. The parts
 * live in `cicd-*.ts`:
 *
 * - `cicd-types`        the domain model
 * - `cicd-core`         repositories, pipelines, pool seeds, `pipelineYaml`
 * - `cicd-test-catalog` test profiles and the flaky / regression test catalog
 * - `cicd-sim`          pure run simulation (`instantiateRun`, `advanceRun`…)
 * - `cicd-runs`         seeded runs, artifacts, deployments, environments
 * - `cicd-logs`         `getJobLog`, generated on demand
 * - `cicd-runners`      runner pools, runners, load series
 * - `cicd-tests`        suites, flaky tests, coverage
 * - `cicd-controls`     policy gates, secrets, freeze windows, posture
 * - `cicd-metrics`      pipeline stats, daily trends, DORA
 */

export * from "./cicd-types"
export * from "./cicd-core"
export * from "./cicd-test-catalog"
export * from "./cicd-sim"
export * from "./cicd-runs"
export * from "./cicd-logs"
export * from "./cicd-runners"
export * from "./cicd-tests"
export * from "./cicd-controls"
export * from "./cicd-metrics"
