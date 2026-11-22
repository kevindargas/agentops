/**
 * Pure run simulation shared by the seed data and the client engine.
 *
 * A run is instantiated from a pipeline definition with a plan (how long each
 * job takes and where, if anywhere, it fails) and then advanced through time
 * with `advanceRun`. The seed advances every run up to the frozen clock, so a
 * run that started three minutes before `NOW` is naturally mid-flight, and the
 * engine keeps advancing the same structure on a timer. Nothing here touches a
 * store or a timer; side effects go through `SimHooks`.
 */

import {
  cicdHash,
  hexFor,
  pipelineJobs,
  poolIdForLabel,
  runnerPoolSeeds,
} from "./cicd-core"
import {
  flakyTestSeeds,
  getTestProfile,
  regressionTests,
  type CatalogTest,
} from "./cicd-test-catalog"
import type {
  FailedTest,
  FailureCategory,
  GateApproval,
  JobKind,
  JobStatus,
  Pipeline,
  PipelineJobDef,
  PipelineRun,
  PipelineRunStatus,
  PipelineStepDef,
  RunCommit,
  RunFailure,
  RunJob,
  RunLinks,
  RunStage,
  RunStep,
  RunTestSummary,
  RunTrigger,
} from "./cicd-types"
import { createRng, NOW } from "./seed"

/* -------------------------------------------------------------------------- */
/* Specs and hooks                                                             */
/* -------------------------------------------------------------------------- */

export interface PlannedFailure {
  category: FailureCategory
  /** Job definition to fail; chosen from the category when omitted. */
  defId?: string
  /** Policy gate that blocks, for Policy gate and Eval gate failures. */
  gateId?: string
  message?: string
  /** Catalog test that fails, for Test failure and Flaky test. */
  testName?: string
  /** Matrix instance that fails, when the job has a matrix. */
  matrixValue?: string
}

export interface PlannedGateDecision {
  status: "Approved" | "Rejected"
  by: { userId: string; comment?: string }[]
  /** Seconds the gate waits before the decision lands. */
  waitSec: number
}

export interface RunSpec {
  id: string
  pipeline: Pipeline
  number: number
  attempt?: number
  retryOf?: string
  trigger: RunTrigger
  branch: string
  /** Default branch or tag: jobs flagged `defaultBranchOnly` run. */
  onDefaultBranch: boolean
  commit: RunCommit
  pullRequest?: { number: number; title: string }
  version?: string
  variables?: Record<string, string>
  links?: RunLinks
  queuedAt: string
  /** Seconds the run waits before its first job is picked up. */
  queueSec: number
  failure?: PlannedFailure
  /** Decisions that resolve gates on their own, by gate definition id. */
  gateDecisions?: Record<string, PlannedGateDecision>
  /** Approvals each gate needs, by gate definition id. Defaults to 1. */
  requiredApprovals?: Record<string, number>
  /** Path filters matched nothing: every job is skipped. */
  skipped?: boolean
  /** Multiplier on every job duration. */
  durationScale?: number
  /** Succeeded jobs kept from the previous attempt (failed-only rerun). */
  carryOver?: RunJob[]
}

export interface SimHooks {
  /** Runner for a job leaving the queue; `undefined` keeps it queued. */
  acquireRunner?: (
    label: string,
    runId: string,
    jobId: string
  ) => string | undefined
  releaseRunner?: (runnerId: string, runId: string, jobId: string) => void
  /** Reason a deploy job may not start yet (lock, freeze window). */
  deployBlocked?: (envId: string, run: PipelineRun) => string | undefined
}

/* -------------------------------------------------------------------------- */
/* Status helpers                                                              */
/* -------------------------------------------------------------------------- */

export const TERMINAL_RUN_STATUSES: PipelineRunStatus[] = [
  "Succeeded",
  "Failed",
  "Canceled",
  "Skipped",
]

export function isRunActive(run: Pick<PipelineRun, "status">) {
  return !TERMINAL_RUN_STATUSES.includes(run.status)
}

const TERMINAL_JOB: JobStatus[] = ["Succeeded", "Failed", "Canceled", "Skipped"]
export const isJobDone = (job: Pick<RunJob, "status">) =>
  TERMINAL_JOB.includes(job.status)

/** Every job of a run in stage order. */
export function runJobs(run: Pick<PipelineRun, "stages">): RunJob[] {
  return run.stages.flatMap((s) => s.jobs)
}

export function getRunJob(run: Pick<PipelineRun, "stages">, jobId: string) {
  return runJobs(run).find((j) => j.id === jobId)
}

const iso = (ms: number) => new Date(ms).toISOString()

/** ISO time `offsetSec` after the run started (or was queued, before it starts). */
export function runTimeAt(run: PipelineRun, offsetSec: number) {
  const base = new Date(run.startedAt ?? run.queuedAt).getTime()
  return iso(base + Math.round(offsetSec * 1000))
}

/** ISO start time of a job, when it has started. */
export function jobStartedAt(run: PipelineRun, job: RunJob) {
  return job.startOffsetSec === undefined
    ? undefined
    : runTimeAt(run, job.startOffsetSec)
}

/* -------------------------------------------------------------------------- */
/* Failure planning                                                            */
/* -------------------------------------------------------------------------- */

const failureKinds: Record<FailureCategory, JobKind[]> = {
  "Test failure": ["test", "integration"],
  "Flaky test": ["integration", "test"],
  "Build error": ["build", "lint", "package", "plan"],
  Infrastructure: [
    "build",
    "deploy",
    "integration",
    "test",
    "publish",
    "eval",
    "plan",
    "package",
    "lint",
  ],
  Timeout: ["integration", "eval", "deploy", "plan", "test"],
  "Policy gate": ["scan", "verify"],
  "Eval gate": ["eval"],
}

const infraStep: Partial<Record<JobKind, string>> = {
  build: "build",
  deploy: "rollout",
  publish: "push",
  eval: "dataset",
  scan: "vuln",
  verify: "resolve",
  smoke: "smoke",
  notify: "notify",
}

const mainStep: Partial<Record<JobKind, string>> = {
  lint: "typecheck",
  test: "test",
  integration: "integration",
  build: "build",
  publish: "push",
  scan: "vuln",
  eval: "eval",
  verify: "signature",
  deploy: "rollout",
  smoke: "smoke",
  plan: "plan",
  package: "package",
  notify: "notify",
}

const gateStep: Record<string, string> = {
  "gate-vuln-critical": "vuln",
  "gate-secrets-scan": "secrets",
  "gate-license-allowlist": "licenses",
  "gate-coverage": "policy",
  "gate-signed-artifact": "signature",
  "gate-provenance": "provenance",
  "gate-change-ticket": "policy",
  "gate-freeze-window": "policy",
  "gate-eval-threshold": "gate",
}

const buildErrors: Record<string, string[]> = {
  Python: [
    'src/agent/graph.py:142: error: Argument 1 to "route" has incompatible type "str | None"; expected "str"  [arg-type]',
    'ERROR: failed to solve: process "/bin/sh -c uv sync --frozen --no-dev" did not complete successfully: exit code: 1',
    "src/tools/registry.py:61:5: F821 Undefined name `ToolPermissionError`",
  ],
  TypeScript: [
    "src/features/approvals/approval-card.tsx(48,31): error TS2339: Property 'approverIds' does not exist on type 'ChangeRequest'.",
    "Failed to compile. ./src/app/(portal)/catalog/page.tsx Module not found: Can't resolve '@/lib/cost-centres'",
  ],
  Go: [
    "internal/router/policy.go:88:17: undefined: providerWeights",
    "internal/gateway/session.go:214:9: cannot use ctx (variable of type context.Context) as *Session value in argument to resume",
  ],
  Kotlin: [
    "e: file:///workspace/src/main/kotlin/payments/PaymentIntent.kt:61:9 Unresolved reference: idempotencyScope",
    "Execution failed for task ':jibDockerBuild'. > Base image pull failed: manifest unknown for eclipse-temurin:21.0.9-jre",
  ],
  HCL: [
    'Error: Unsupported argument on modules/eks/node_groups.tf line 42: An argument named "max_unavailable_percentage" is not expected here.',
  ],
}

const infraErrors = [
  "The runner lost communication with the server: the node was drained by the cluster autoscaler while the job was running.",
  "Error response from daemon: toomanyrequests: rate limit exceeded while pulling the base image.",
  "write /var/lib/docker/tmp/GetImageBlob: no space left on device",
  "Unable to connect to the server: net/http: TLS handshake timeout",
  "Error: connect ECONNRESET 10.42.18.7:443 while downloading the dependency cache",
]

const gateMessages: Record<string, string> = {
  "gate-vuln-critical":
    "1 CRITICAL vulnerability found: CVE-2026-31337 in libssl3 3.0.13 (fixed in 3.0.16). Policy forbids shipping open criticals.",
  "gate-secrets-scan":
    "gitleaks found 1 leak: generic-api-key in config/dev.env:14 (commit introduced in this push).",
  "gate-license-allowlist":
    "License AGPL-3.0-only (package pdf-extract-kit 2.4.1) is not on the allowlist.",
  "gate-coverage":
    "Line coverage dropped below the repository threshold on changed files.",
  "gate-signed-artifact":
    "no matching signatures: the image was not signed by the CI workload identity.",
  "gate-provenance":
    "provenance verification failed: expected SLSA level 3 builder, attestation reports level 1.",
  "gate-change-ticket":
    "No approved change request is linked to this production deployment.",
  "gate-freeze-window":
    "Deployment blocked: the target environment is inside an active freeze window and the run has no exception.",
  "gate-eval-threshold":
    "Composite 82.4 is below the release threshold of 85 (3 regressions on the golden set).",
}

function pickTest(
  pipelineId: string,
  category: FailureCategory,
  key: string
): CatalogTest | undefined {
  const pool: CatalogTest[] = (
    category === "Flaky test" ? flakyTestSeeds : regressionTests
  ).filter((t) => t.pipelineId === pipelineId)
  if (!pool.length) return undefined
  return pool[cicdHash(key) % pool.length]
}

interface ResolvedFailure {
  def: PipelineJobDef
  stepId: string
  failure: Omit<RunFailure, "jobId">
  test?: CatalogTest
}

function resolveFailure(
  spec: RunSpec,
  language: string
): ResolvedFailure | undefined {
  const planned = spec.failure
  if (!planned) return undefined
  const defs = pipelineJobs(spec.pipeline).filter(
    (d) => !d.manual && (spec.onDefaultBranch || !d.defaultBranchOnly)
  )
  let category = planned.category
  let test: CatalogTest | undefined
  if (category === "Test failure" || category === "Flaky test") {
    test =
      [...flakyTestSeeds, ...regressionTests].find(
        (t) => t.pipelineId === spec.pipeline.id && t.name === planned.testName
      ) ?? pickTest(spec.pipeline.id, category, spec.id)
    if (!test) category = "Build error"
  }
  let def = planned.defId ? defs.find((d) => d.id === planned.defId) : undefined
  if (!def && test) def = defs.find((d) => d.kind === test!.jobKind)
  if (!def)
    for (const kind of failureKinds[category]) {
      const candidates = defs.filter((d) => d.kind === kind)
      if (candidates.length) {
        def = candidates[cicdHash(spec.id + kind) % candidates.length]
        break
      }
    }
  if (!def) {
    category = "Infrastructure"
    def = defs[cicdHash(spec.id) % defs.length]
  }
  if (!def) return undefined

  const h = cicdHash(`${spec.id}:${def.id}`)
  const has = (id: string) => def!.steps.some((s) => s.id === id)
  const fallbackStep = mainStep[def.kind] ?? def.steps[1]?.id ?? def.steps[0].id
  let stepId = fallbackStep
  let message = planned.message ?? ""
  let exitCode = 1
  let gateId = planned.gateId
  switch (category) {
    case "Test failure":
    case "Flaky test":
      stepId = def.kind === "integration" ? "integration" : "test"
      message =
        message ||
        `${test?.name ?? "1 test"} failed${category === "Flaky test" ? " after 2 retries" : ""}`
      break
    case "Build error": {
      const pool = buildErrors[language] ?? buildErrors.Python
      stepId =
        def.kind === "lint" ? "typecheck" : (mainStep[def.kind] ?? stepId)
      message = message || pool[h % pool.length]
      break
    }
    case "Infrastructure":
      stepId = infraStep[def.kind] ?? "install"
      message = message || infraErrors[h % infraErrors.length]
      exitCode = h % 2 ? 137 : 143
      break
    case "Timeout":
      stepId = mainStep[def.kind] ?? stepId
      message =
        message ||
        `The job exceeded the maximum execution time of ${def.timeoutMin}m and was terminated.`
      exitCode = 124
      break
    case "Policy gate": {
      const options =
        def.kind === "verify"
          ? ["gate-signed-artifact", "gate-change-ticket", "gate-provenance"]
          : [
              "gate-vuln-critical",
              "gate-secrets-scan",
              "gate-license-allowlist",
            ]
      gateId = gateId ?? options[h % options.length]
      stepId = gateStep[gateId] ?? "policy"
      message = message || gateMessages[gateId]
      exitCode = 2
      break
    }
    case "Eval gate":
      gateId = "gate-eval-threshold"
      stepId = "gate"
      message = message || gateMessages[gateId]
      exitCode = 3
      break
  }
  if (!has(stepId)) stepId = fallbackStep
  return {
    def,
    stepId,
    test,
    failure: {
      category,
      stepId,
      message,
      gateId,
      exitCode,
      testName: test?.name,
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Instantiation                                                               */
/* -------------------------------------------------------------------------- */

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

/** Run job id for a definition and one matrix value. */
export function runJobId(defId: string, matrixValue?: string) {
  return matrixValue === undefined ? defId : `${defId}-${slug(matrixValue)}`
}

function layoutSteps(
  defs: PipelineStepDef[],
  totalSec: number,
  fail?: { stepId: string; fraction: number; padToSec?: number }
): { steps: RunStep[]; totalSec: number } {
  const weight = defs.reduce((s, d) => s + d.weight, 0)
  const steps: RunStep[] = []
  let cursor = 0
  let failed = false
  for (const d of defs) {
    let duration = Math.max(1, Math.round((totalSec * d.weight) / weight))
    if (failed && d.id !== "cleanup") {
      steps.push({
        id: d.id,
        name: d.name,
        status: "Pending",
        startOffsetSec: cursor,
        durationSec: 0,
      })
      continue
    }
    if (fail && d.id === fail.stepId) {
      duration = Math.max(1, Math.round(duration * fail.fraction))
      if (fail.padToSec) duration = Math.max(duration, fail.padToSec - cursor)
      failed = true
    }
    steps.push({
      id: d.id,
      name: d.name,
      status: "Pending",
      startOffsetSec: cursor,
      durationSec: duration,
    })
    cursor += duration
  }
  return { steps, totalSec: cursor }
}

/** Step statuses for a job at its current `elapsedSec`. */
function settleSteps(job: RunJob): RunStep[] {
  const failStep = job.plan.failStepId
  let afterFailure = false
  return job.steps.map((s) => {
    const end = s.startOffsetSec + s.durationSec
    let status: JobStatus
    if (job.status === "Skipped") status = "Skipped"
    else if (job.status === "Waiting approval") status = "Waiting approval"
    else if (job.status === "Pending" || job.status === "Queued")
      status = "Pending"
    else if (afterFailure) status = s.id === "cleanup" ? "Succeeded" : "Skipped"
    else if (job.status === "Failed" && s.id === failStep) {
      status = "Failed"
      afterFailure = true
    } else if (job.elapsedSec >= end) status = "Succeeded"
    else if (job.elapsedSec >= s.startOffsetSec)
      status =
        job.status === "Running"
          ? "Running"
          : job.status === "Canceled"
            ? "Canceled"
            : "Succeeded"
    else status = job.status === "Running" ? "Pending" : "Skipped"
    return s.status === status ? s : { ...s, status }
  })
}

/**
 * Build a Queued run from a pipeline definition. Every job starts Pending
 * with its planned duration and outcome; `advanceRun` moves it from there.
 */
export function instantiateRun(
  spec: RunSpec,
  language = "Python"
): PipelineRun {
  const scale = spec.durationScale ?? 1
  const resolved = spec.skipped ? undefined : resolveFailure(spec, language)
  const allDefs = pipelineJobs(spec.pipeline)
  const instancesOf = (defId: string) => {
    const d = allDefs.find((x) => x.id === defId)
    if (!d) return []
    return d.matrix
      ? d.matrix.values.map((v) => runJobId(d.id, v))
      : [runJobId(d.id)]
  }
  /** Matrix instance that carries the failure. */
  const failInstance = resolved
    ? resolved.def.matrix
      ? runJobId(
          resolved.def.id,
          spec.failure?.matrixValue &&
            resolved.def.matrix.values.includes(spec.failure.matrixValue)
            ? spec.failure.matrixValue
            : resolved.def.matrix.values[
                cicdHash(spec.id) % resolved.def.matrix.values.length
              ]
        )
      : resolved.def.id
    : undefined
  const carried = new Map((spec.carryOver ?? []).map((j) => [j.id, j]))

  const stages: RunStage[] = spec.pipeline.stages.map((s) => ({
    id: s.id,
    name: s.name,
    status: "Pending",
    jobs: s.jobs.flatMap((d) => {
      const values: (string | undefined)[] = d.matrix
        ? d.matrix.values
        : [undefined]
      return values.map((value): RunJob => {
        const id = runJobId(d.id, value)
        const kept = carried.get(id)
        if (kept)
          return {
            ...kept,
            reusedFromRunId: kept.reusedFromRunId ?? spec.retryOf,
            startOffsetSec: 0,
            runnerId: kept.runnerId,
          }
        const rng = createRng(cicdHash(`${spec.id}:${id}`))
        const fails = failInstance === id
        const decision = spec.gateDecisions?.[d.id]
        const baseTotal = d.manual
          ? (decision?.waitSec ?? 0)
          : Math.max(4, Math.round(d.typicalSec * scale * (0.84 + rng() * 0.4)))
        let total = baseTotal
        const fraction = 0.35 + rng() * 0.55
        const timedOut = fails && resolved?.failure.category === "Timeout"
        if (timedOut) total = Math.max(total, d.timeoutMin * 60)
        const layout = d.manual
          ? {
              steps: d.steps.map((st): RunStep => ({
                id: st.id,
                name: st.name,
                status: "Pending",
                startOffsetSec: 0,
                durationSec: total,
              })),
              totalSec: total,
            }
          : layoutSteps(
              d.steps,
              total,
              fails
                ? {
                    stepId: resolved!.stepId,
                    fraction,
                    padToSec: timedOut ? d.timeoutMin * 60 : undefined,
                  }
                : undefined
            )
        const skippedByBranch = d.defaultBranchOnly && !spec.onDefaultBranch
        return {
          id,
          defId: d.id,
          name: value === undefined ? d.name : `${d.name} (${value})`,
          kind: d.kind,
          stageId: s.id,
          status: spec.skipped || skippedByBranch ? "Skipped" : "Pending",
          needs: d.needs.flatMap(instancesOf),
          runnerLabel: d.runsOn,
          durationSec: layout.totalSec,
          elapsedSec: 0,
          queuedSec: 0,
          manual: !!d.manual,
          allowFailure: !!d.allowFailure,
          timeoutMin: d.timeoutMin,
          environmentId: d.environmentId,
          matrixValue: value,
          steps: layout.steps,
          approvals: [],
          requiredApprovals: d.manual
            ? (spec.requiredApprovals?.[d.id] ?? 1)
            : 0,
          plan: {
            outcome: fails ? "Failed" : "Succeeded",
            queueSec: d.manual ? 0 : Math.round(2 + rng() * 14),
            failStepId: fails ? resolved!.stepId : undefined,
            failure: fails ? resolved!.failure : undefined,
            autoDecision: decision
              ? { status: decision.status, by: decision.by }
              : undefined,
          },
        }
      })
    }),
  }))

  const run: PipelineRun = {
    id: spec.id,
    pipelineId: spec.pipeline.id,
    repoId: spec.pipeline.repoId,
    number: spec.number,
    attempt: spec.attempt ?? 1,
    retryOf: spec.retryOf,
    status: spec.skipped ? "Skipped" : "Queued",
    trigger: spec.trigger,
    branch: spec.branch,
    commit: spec.commit,
    pullRequest: spec.pullRequest,
    version: spec.version,
    variables: spec.variables ?? {},
    queuedAt: spec.queuedAt,
    startedAt: spec.skipped ? spec.queuedAt : undefined,
    finishedAt: spec.skipped ? spec.queuedAt : undefined,
    queueSec: 0,
    durationSec: 0,
    stages,
    artifactIds: [],
    deploymentIds: [],
    links: spec.links ?? {},
    buildMinutes: 0,
    cost: 0,
    plannedQueueSec: spec.skipped ? 0 : spec.queueSec,
  }
  return spec.skipped ? finalize(run) : run
}

/* -------------------------------------------------------------------------- */
/* Advancing                                                                   */
/* -------------------------------------------------------------------------- */

function cloneRun(run: PipelineRun): PipelineRun {
  return {
    ...run,
    stages: run.stages.map((s) => ({
      ...s,
      jobs: s.jobs.map((j) => ({ ...j, approvals: [...j.approvals] })),
    })),
  }
}

const costPerMinute = new Map(
  runnerPoolSeeds.map((p) => [p.id, p.costPerMinute])
)

function stageStatus(jobs: RunJob[]): JobStatus {
  const has = (s: JobStatus) => jobs.some((j) => j.status === s)
  if (has("Running") || has("Queued")) return "Running"
  if (has("Waiting approval")) return "Waiting approval"
  if (jobs.some((j) => j.status === "Failed" && !j.allowFailure))
    return "Failed"
  if (has("Canceled")) return "Canceled"
  if (jobs.every((j) => j.status === "Skipped")) return "Skipped"
  if (jobs.every((j) => j.status === "Pending")) return "Pending"
  if (has("Pending")) return "Running"
  return "Succeeded"
}

function runStatus(run: PipelineRun): PipelineRunStatus {
  if (run.status === "Canceled" || run.status === "Skipped") return run.status
  if (run.status === "Queued" && !run.startedAt) return "Queued"
  const jobs = runJobs(run)
  const has = (s: JobStatus) => jobs.some((j) => j.status === s)
  if (has("Running") || has("Queued")) return "Running"
  if (has("Waiting approval")) return "Waiting approval"
  if (has("Pending")) return "Running"
  if (jobs.some((j) => j.status === "Failed" && !j.allowFailure))
    return "Failed"
  return "Succeeded"
}

/** Test totals for a run once its test jobs have finished. */
export function testSummaryFor(run: PipelineRun): RunTestSummary | undefined {
  const profile = getTestProfile(run.pipelineId)
  if (!profile) return undefined
  const jobs = runJobs(run).filter(
    (j) => j.kind === "test" || j.kind === "integration"
  )
  const ran = jobs.filter(
    (j) => j.status === "Succeeded" || j.status === "Failed"
  )
  if (!ran.length || jobs.some((j) => !isJobDone(j))) return undefined
  const h = cicdHash(run.id)
  const integrationRan = ran.some((j) => j.kind === "integration")
  const total =
    profile.tests + (integrationRan ? (profile.integrationTests ?? 0) : 0)
  const failedTests: FailedTest[] = []
  const category = run.failure?.category
  if (category === "Test failure" || category === "Flaky test") {
    const test = [...flakyTestSeeds, ...regressionTests].find(
      (t) => t.pipelineId === run.pipelineId && t.name === run.failure?.testName
    )
    if (test) {
      failedTests.push({
        name: test.name,
        suite: test.suite,
        file: test.file,
        error: test.error,
        flakyTestId: flakyTestSeeds.find((f) => f.name === test.name)?.id,
      })
      if (category === "Test failure" && h % 3 === 0) {
        const others = regressionTests.filter(
          (t) => t.pipelineId === run.pipelineId && t.name !== test.name
        )
        const extra = others[h % Math.max(1, others.length)]
        if (extra)
          failedTests.push({
            name: extra.name,
            suite: extra.suite,
            file: extra.file,
            error: extra.error,
          })
      }
    }
  }
  const skipped = 3 + (h % 12)
  const flaky = (category === "Flaky test" ? 1 : 0) + (h % 7 === 0 ? 1 : 0)
  const ageDays = Math.min(
    30,
    Math.max(0, (NOW.getTime() - new Date(run.queuedAt).getTime()) / 86_400_000)
  )
  const base =
    profile.coverageTo +
    ((profile.coverageFrom - profile.coverageTo) * ageDays) / 30
  const onMain = !run.pullRequest
  const coveragePct =
    Math.round((base + (onMain ? 0 : ((h % 9) - 4) * 0.12)) * 10) / 10
  return {
    passed: total - failedTests.length - skipped,
    failed: failedTests.length,
    skipped,
    flaky,
    coveragePct,
    durationSec: Math.round(ran.reduce((s, j) => s + j.elapsedSec, 0)),
    failedTests,
  }
}

function finalize(run: PipelineRun): PipelineRun {
  for (const s of run.stages) {
    s.jobs = s.jobs.map((j) => {
      const steps = settleSteps(j)
      return steps.some((st, i) => st !== j.steps[i]) ? { ...j, steps } : j
    })
    s.status = stageStatus(s.jobs)
  }
  run.status = runStatus(run)
  const jobs = runJobs(run)
  let minutes = 0
  let cost = 0
  for (const j of jobs) {
    if (j.manual || j.reusedFromRunId) continue
    const m = j.elapsedSec / 60
    minutes += m
    cost += m * (costPerMinute.get(poolIdForLabel(j.runnerLabel)) ?? 0)
  }
  run.buildMinutes = Math.round(minutes * 10) / 10
  run.cost = Math.round(cost * 1000) / 1000
  if (!run.failure) {
    const failed = jobs.find(
      (j) => j.status === "Failed" && !j.allowFailure && j.plan.failure
    )
    if (failed) run.failure = { ...failed.plan.failure!, jobId: failed.id }
  }
  if (!run.tests) run.tests = testSummaryFor(run)
  if (!isRunActive(run) && run.startedAt && !run.finishedAt)
    run.finishedAt = runTimeAt(run, run.durationSec)
  return run
}

/** Move Pending jobs whose needs are settled, and start queued ones. */
function startReady(run: PipelineRun, hooks: SimHooks): boolean {
  let changed = false
  const jobs = runJobs(run)
  const byId = new Map(jobs.map((j) => [j.id, j]))
  for (const j of jobs) {
    if (j.status === "Pending") {
      const deps = j.needs.map((id) => byId.get(id)).filter(Boolean) as RunJob[]
      const blocked = deps.some(
        (d) =>
          d.status === "Skipped" ||
          d.status === "Canceled" ||
          (d.status === "Failed" && !d.allowFailure)
      )
      if (blocked) {
        j.status = "Skipped"
        changed = true
      } else if (deps.every((d) => isJobDone(d))) {
        j.status = j.manual ? "Waiting approval" : "Queued"
        if (j.manual) j.startOffsetSec = run.durationSec
        changed = true
      }
    }
    if (j.status === "Queued" && j.queuedSec >= j.plan.queueSec) {
      if (
        j.kind === "deploy" &&
        j.environmentId &&
        hooks.deployBlocked?.(j.environmentId, run)
      )
        continue
      const runnerId = hooks.acquireRunner
        ? hooks.acquireRunner(j.runnerLabel, run.id, j.id)
        : `rnr-${j.runnerLabel}`
      if (!runnerId) continue
      j.runnerId = runnerId
      j.status = "Running"
      j.startOffsetSec = run.durationSec
      changed = true
    }
  }
  return changed
}

/**
 * Advance a run by `dtSec` seconds of pipeline time and return the new run
 * (the input is not mutated). Event-driven, so any `dtSec` gives the same
 * result as many small steps.
 */
export function advanceRun(
  input: PipelineRun,
  dtSec: number,
  hooks: SimHooks = {}
): PipelineRun {
  if (!isRunActive(input)) return input
  const run = cloneRun(input)
  let dt = Math.max(0, dtSec)

  if (run.status === "Queued" && !run.startedAt) {
    const wait = Math.min(dt, Math.max(0, run.plannedQueueSec - run.queueSec))
    run.queueSec += wait
    dt -= wait
    if (run.queueSec < run.plannedQueueSec) return run
    run.startedAt = iso(
      new Date(run.queuedAt).getTime() + Math.round(run.queueSec * 1000)
    )
    run.status = "Running"
  }

  for (let guard = 0; guard < 2000; guard++) {
    while (startReady(run, hooks)) {
      /* settle cascades (skips, gates) before measuring the next event */
    }
    const jobs = runJobs(run)
    const running = jobs.filter((j) => j.status === "Running")
    const queued = jobs.filter((j) => j.status === "Queued")
    const waiting = jobs.filter((j) => j.status === "Waiting approval")
    const autoGates = waiting.filter((j) => j.plan.autoDecision)
    let next = Infinity
    for (const j of running) next = Math.min(next, j.durationSec - j.elapsedSec)
    for (const j of queued)
      if (j.queuedSec < j.plan.queueSec)
        next = Math.min(next, j.plan.queueSec - j.queuedSec)
    for (const j of autoGates)
      next = Math.min(next, j.durationSec - j.elapsedSec)

    const idle = next === Infinity
    if (idle && !queued.length && !waiting.length) break
    const stepDt = idle ? dt : Math.min(dt, Math.max(0, next))
    for (const j of running) j.elapsedSec += stepDt
    for (const j of queued) j.queuedSec += stepDt
    for (const j of waiting) {
      j.elapsedSec += stepDt
      // A gate waiting on a person has no planned length: it lasts as long as it waits.
      if (!j.plan.autoDecision) j.durationSec = j.elapsedSec
    }
    run.durationSec += stepDt
    dt -= stepDt

    for (const j of running) {
      if (j.elapsedSec < j.durationSec - 1e-6) continue
      j.elapsedSec = j.durationSec
      j.status = j.plan.outcome
      if (j.runnerId) hooks.releaseRunner?.(j.runnerId, run.id, j.id)
      if (j.status === "Failed" && !j.allowFailure && !run.failure)
        run.failure = { ...j.plan.failure!, jobId: j.id }
    }
    for (const j of autoGates) {
      if (j.elapsedSec < j.durationSec - 1e-6) continue
      const decision = j.plan.autoDecision!
      const at = runTimeAt(run, run.durationSec)
      j.approvals = decision.by.map((b) => ({
        userId: b.userId,
        status: decision.status,
        at,
        comment: b.comment,
      }))
      j.elapsedSec = j.durationSec
      if (decision.status === "Approved") j.status = "Succeeded"
      else {
        j.status = "Failed"
        run.failure = run.failure ?? rejectionFailure(j, decision.by[0])
      }
    }
    if (dt <= 1e-6) {
      while (startReady(run, hooks)) {
        /* pick up jobs released by the last completion */
      }
      break
    }
  }
  return finalize(run)
}

function rejectionFailure(
  job: RunJob,
  by: { userId: string; comment?: string }
): RunFailure {
  return {
    category: "Policy gate",
    jobId: job.id,
    stepId: job.steps[0]?.id ?? "approval",
    message: by.comment
      ? `Approval rejected: ${by.comment}`
      : "Approval rejected.",
    exitCode: 1,
  }
}

/** Advance until the run is terminal or stuck on a manual gate. */
export function settleRun(run: PipelineRun, hooks: SimHooks = {}) {
  return advanceRun(run, 30 * 86_400, hooks)
}

/* -------------------------------------------------------------------------- */
/* Transitions                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Cancel an active run: running and queued jobs are Canceled, pending ones
 * Skipped. Returns the run plus the runners that must be freed.
 */
export function cancelRunTransition(input: PipelineRun): {
  run: PipelineRun
  releasedRunnerIds: string[]
} {
  if (!isRunActive(input)) return { run: input, releasedRunnerIds: [] }
  const run = cloneRun(input)
  const released: string[] = []
  for (const j of runJobs(run)) {
    if (j.status === "Running") {
      if (j.runnerId) released.push(j.runnerId)
      j.status = "Canceled"
      j.durationSec = j.elapsedSec
    } else if (j.status === "Queued" || j.status === "Waiting approval") {
      j.status = "Canceled"
      j.durationSec = j.elapsedSec
    } else if (j.status === "Pending") j.status = "Skipped"
  }
  if (!run.startedAt) {
    run.startedAt = runTimeAt(run, run.queueSec)
  }
  run.status = "Canceled"
  run.finishedAt = runTimeAt(run, run.durationSec)
  return { run: finalize(run), releasedRunnerIds: released }
}

export type GateBlockedReason =
  | { kind: "not-found" }
  | { kind: "not-waiting"; status: JobStatus }
  | { kind: "self-approval"; userId: string }
  | { kind: "already-decided"; userId: string }

export type GateTransitionResult =
  | { ok: true; run: PipelineRun; opened: boolean }
  | { ok: false; blocked: GateBlockedReason }

/**
 * Record one approval on a waiting gate. The gate opens (`opened: true`) once
 * it has `requiredApprovals` approvals; downstream jobs start on the next
 * `advanceRun`. `preventSelfApproval` rejects the person who triggered the run.
 */
export function approveGateTransition(
  input: PipelineRun,
  jobId: string,
  decision: { userId: string; comment?: string; at: string },
  opts: { preventSelfApproval?: boolean } = {}
): GateTransitionResult {
  const existing = getRunJob(input, jobId)
  if (!existing || !existing.manual)
    return { ok: false, blocked: { kind: "not-found" } }
  if (existing.status !== "Waiting approval")
    return {
      ok: false,
      blocked: { kind: "not-waiting", status: existing.status },
    }
  if (
    opts.preventSelfApproval &&
    (decision.userId === input.trigger.actorId ||
      decision.userId === input.commit.authorId)
  )
    return {
      ok: false,
      blocked: { kind: "self-approval", userId: decision.userId },
    }
  if (existing.approvals.some((a) => a.userId === decision.userId))
    return {
      ok: false,
      blocked: { kind: "already-decided", userId: decision.userId },
    }
  const run = cloneRun(input)
  const job = getRunJob(run, jobId)!
  const approval: GateApproval = {
    userId: decision.userId,
    status: "Approved",
    at: decision.at,
    comment: decision.comment,
  }
  job.approvals.push(approval)
  const approved = job.approvals.filter((a) => a.status === "Approved").length
  const opened = approved >= Math.max(1, job.requiredApprovals)
  if (opened) {
    job.status = "Succeeded"
    job.durationSec = job.elapsedSec
    job.steps = job.steps.map((s) => ({ ...s, durationSec: job.elapsedSec }))
  }
  return { ok: true, run: finalize(run), opened }
}

/** Reject a waiting gate: the gate fails and everything behind it is skipped. */
export function rejectGateTransition(
  input: PipelineRun,
  jobId: string,
  decision: { userId: string; comment?: string; at: string },
  hooks: SimHooks = {}
): GateTransitionResult {
  const existing = getRunJob(input, jobId)
  if (!existing || !existing.manual)
    return { ok: false, blocked: { kind: "not-found" } }
  if (existing.status !== "Waiting approval")
    return {
      ok: false,
      blocked: { kind: "not-waiting", status: existing.status },
    }
  const run = cloneRun(input)
  const job = getRunJob(run, jobId)!
  job.approvals.push({
    userId: decision.userId,
    status: "Rejected",
    at: decision.at,
    comment: decision.comment,
  })
  job.status = "Failed"
  job.durationSec = job.elapsedSec
  job.steps = job.steps.map((s) => ({ ...s, durationSec: job.elapsedSec }))
  run.failure = rejectionFailure(job, decision)
  // Settle the skip cascade without consuming time.
  return { ok: true, run: advanceRun(finalize(run), 0, hooks), opened: false }
}

/** Categories a retry is expected to clear. */
export const TRANSIENT_FAILURES: FailureCategory[] = [
  "Flaky test",
  "Infrastructure",
  "Timeout",
]

/**
 * Spec for retrying `run`. Transient failures (flaky test, infrastructure,
 * timeout) pass on retry; real ones fail the same way. With `failedOnly`,
 * jobs that succeeded are carried over instead of re-executed.
 */
export function rerunSpec(
  run: PipelineRun,
  pipeline: Pipeline,
  opts: {
    id: string
    number: number
    queuedAt: string
    failedOnly?: boolean
    actorId?: string
    onDefaultBranch: boolean
  }
): RunSpec {
  const transient =
    !run.failure || TRANSIENT_FAILURES.includes(run.failure.category)
  const failedJob = run.failure ? getRunJob(run, run.failure.jobId) : undefined
  return {
    id: opts.id,
    pipeline,
    number: opts.number,
    attempt: run.attempt + 1,
    retryOf: run.id,
    trigger: { ...run.trigger, actorId: opts.actorId ?? run.trigger.actorId },
    branch: run.branch,
    onDefaultBranch: opts.onDefaultBranch,
    commit: run.commit,
    pullRequest: run.pullRequest,
    version: run.version,
    variables: run.variables,
    links: run.links,
    queuedAt: opts.queuedAt,
    queueSec: 6,
    failure:
      transient || !run.failure || failedJob?.manual
        ? undefined
        : {
            category: run.failure.category,
            defId: failedJob?.defId,
            gateId: run.failure.gateId,
            message: run.failure.message,
            testName: run.failure.testName,
            matrixValue: failedJob?.matrixValue,
          },
    requiredApprovals: Object.fromEntries(
      runJobs(run)
        .filter((j) => j.manual)
        .map((j) => [j.defId, j.requiredApprovals])
    ),
    carryOver: opts.failedOnly
      ? runJobs(run).filter((j) => j.status === "Succeeded")
      : undefined,
  }
}

/** Deterministic 40-char commit sha for a key. */
export function shaFor(key: string) {
  return hexFor(`sha:${key}`, 40)
}
