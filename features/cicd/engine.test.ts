import { beforeEach, describe, expect, it } from "vitest"

import { auditStore } from "@/features/agentops/audit/audit-store"
import {
  cicdEnvironments,
  cicdFreezeWindows,
  getArtifact,
  getPipeline,
  getRunJob,
  isRunActive,
  pipelineRuns,
  policyGates,
  runJobs,
  shaFor,
  type PipelineRun,
  type RunSpec,
} from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"
import {
  advanceDeployment,
  advanceRun,
  approveDeployment,
  approveGate,
  approveGateTransition,
  branchAllowed,
  cancelRun,
  cancelRunTransition,
  checkDeployment,
  describeBlocked,
  engineConfig,
  engineNow,
  isEngineBusy,
  instantiateRun,
  isParked,
  lockEnvironment,
  rejectDeployment,
  rejectGate,
  rejectGateTransition,
  rerunRun,
  rerunSpec,
  resetEngine,
  rollbackEnvironment,
  settleRun,
  standaloneDeploySec,
  startDeployment,
  startRun,
  tickEngine,
  unlockEnvironment,
} from "./engine"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  gateStore,
  runnerStore,
  runStore,
} from "./store"

const ci = getPipeline("pl-support-triage-ci")!
const cd = getPipeline("pl-support-triage-cd")!

function spec(overrides: Partial<RunSpec> = {}): RunSpec {
  return {
    id: "run-test-1",
    pipeline: ci,
    number: 1,
    trigger: { kind: "manual", actorId: "u-014" },
    branch: "main",
    onDefaultBranch: true,
    commit: { sha: shaFor("test"), message: "test: run", authorId: "u-014" },
    queuedAt: NOW.toISOString(),
    queueSec: 5,
    ...overrides,
  }
}

const statuses = (run: PipelineRun) =>
  Object.fromEntries(runJobs(run).map((j) => [j.id, j.status]))

describe("pure run transitions", () => {
  it("instantiates a Queued run with every job Pending", () => {
    const run = instantiateRun(spec())
    expect(run.status).toBe("Queued")
    expect(run.startedAt).toBeUndefined()
    expect(runJobs(run).every((j) => j.status === "Pending")).toBe(true)
    // The Python matrix expands into one job per version.
    expect(runJobs(run).map((j) => j.id)).toEqual([
      "lint",
      "test-3-12",
      "test-3-13",
      "build",
      "scan",
      "eval",
      "publish",
      "deploy-dev",
    ])
    expect(getRunJob(run, "build")!.needs).toEqual([
      "lint",
      "test-3-12",
      "test-3-13",
    ])
  })

  it("skips default-branch-only jobs on a pull request", () => {
    const run = settleRun(
      instantiateRun(spec({ branch: "feat/x", onDefaultBranch: false }))
    )
    expect(run.status).toBe("Succeeded")
    expect(statuses(run)).toMatchObject({
      publish: "Skipped",
      "deploy-dev": "Skipped",
      eval: "Succeeded",
    })
  })

  it("does not mutate its input and starts after the planned queue time", () => {
    const queued = instantiateRun(spec())
    const frozen = JSON.stringify(queued)
    const waiting = advanceRun(queued, 3)
    expect(waiting.status).toBe("Queued")
    expect(waiting.queueSec).toBe(3)
    const started = advanceRun(waiting, 30)
    expect(JSON.stringify(queued)).toBe(frozen)
    expect(started.status).toBe("Running")
    expect(started.queueSec).toBe(5)
    expect(new Date(started.startedAt!).getTime()).toBe(NOW.getTime() + 5000)
    expect(
      runJobs(started).some((j) => j.status === "Running" && j.runnerId)
    ).toBe(true)
  })

  it("gives the same result for one long step as for many short ones", () => {
    const start = instantiateRun(spec())
    let stepped = start
    for (let i = 0; i < 400 && isRunActive(stepped); i++)
      stepped = advanceRun(stepped, 7)
    const once = settleRun(start)
    expect(stepped.status).toBe("Succeeded")
    expect(once.status).toBe("Succeeded")
    expect(Math.round(stepped.durationSec)).toBe(Math.round(once.durationSec))
    expect(statuses(stepped)).toEqual(statuses(once))
    expect(once.finishedAt).toBeDefined()
    expect(once.buildMinutes).toBeGreaterThan(5)
    expect(once.cost).toBeGreaterThan(0)
    expect(once.tests?.failed).toBe(0)
  })

  it("fails at the planned step and skips what depends on it", () => {
    const run = settleRun(
      instantiateRun(spec({ failure: { category: "Test failure" } }))
    )
    expect(run.status).toBe("Failed")
    const failure = run.failure!
    expect(failure.category).toBe("Test failure")
    expect(failure.testName).toBeTruthy()
    const job = getRunJob(run, failure.jobId)!
    expect(job.kind).toBe("test")
    expect(job.steps.find((s) => s.id === failure.stepId)!.status).toBe(
      "Failed"
    )
    expect(job.steps.find((s) => s.id === "coverage")!.status).toBe("Skipped")
    expect(job.steps.find((s) => s.id === "cleanup")!.status).toBe("Succeeded")
    // Lint is independent and still finishes; the build never starts.
    expect(statuses(run)).toMatchObject({
      lint: "Succeeded",
      build: "Skipped",
      publish: "Skipped",
    })
    expect(run.tests?.failedTests[0].name).toBe(failure.testName)
  })

  it("runs a timed-out job for its full timeout", () => {
    const run = settleRun(
      instantiateRun(spec({ failure: { category: "Timeout", defId: "eval" } }))
    )
    const job = getRunJob(run, "eval")!
    expect(run.failure?.exitCode).toBe(124)
    expect(job.status).toBe("Failed")
    expect(job.elapsedSec).toBeGreaterThanOrEqual(job.timeoutMin * 60)
  })

  it("stops at a manual gate until it is approved", () => {
    const parked = settleRun(
      instantiateRun(spec({ pipeline: cd, id: "run-test-cd" }))
    )
    expect(parked.status).toBe("Waiting approval")
    expect(isParked(parked)).toBe(true)
    expect(statuses(parked)).toMatchObject({
      "eval-gate": "Succeeded",
      "approve-prod": "Waiting approval",
      "deploy-prod-us": "Pending",
    })
    const at = NOW.toISOString()
    const self = approveGateTransition(
      parked,
      "approve-prod",
      { userId: "u-014", at },
      { preventSelfApproval: true }
    )
    expect(self).toEqual({
      ok: false,
      blocked: { kind: "self-approval", userId: "u-014" },
    })
    expect(
      approveGateTransition(parked, "lint", { userId: "u-001", at })
    ).toMatchObject({ ok: false, blocked: { kind: "not-found" } })

    const approved = approveGateTransition(parked, "approve-prod", {
      userId: "u-001",
      comment: "ship it",
      at,
    })
    if (!approved.ok) throw new Error("expected approval")
    expect(approved.opened).toBe(true)
    expect(approved.run.status).toBe("Running")
    expect(getRunJob(approved.run, "approve-prod")!.approvals).toEqual([
      { userId: "u-001", status: "Approved", at, comment: "ship it" },
    ])
    const done = settleRun(approved.run)
    expect(done.status).toBe("Succeeded")
    expect(
      approveGateTransition(done, "approve-prod", { userId: "u-004", at })
    ).toMatchObject({ ok: false, blocked: { kind: "not-waiting" } })
  })

  it("needs every required approval before the gate opens", () => {
    const parked = settleRun(
      instantiateRun(
        spec({
          pipeline: cd,
          id: "run-test-two",
          requiredApprovals: { "approve-prod": 2 },
        })
      )
    )
    const at = NOW.toISOString()
    const first = approveGateTransition(parked, "approve-prod", {
      userId: "u-001",
      at,
    })
    if (!first.ok) throw new Error("expected approval")
    expect(first.opened).toBe(false)
    expect(first.run.status).toBe("Waiting approval")
    expect(
      approveGateTransition(first.run, "approve-prod", { userId: "u-001", at })
    ).toMatchObject({ ok: false, blocked: { kind: "already-decided" } })
    const second = approveGateTransition(first.run, "approve-prod", {
      userId: "u-004",
      at,
    })
    expect(second).toMatchObject({ ok: true, opened: true })
  })

  it("fails the run when a gate is rejected", () => {
    const parked = settleRun(
      instantiateRun(spec({ pipeline: cd, id: "run-test-reject" }))
    )
    const rejected = rejectGateTransition(parked, "approve-prod", {
      userId: "u-004",
      comment: "error rate too high",
      at: NOW.toISOString(),
    })
    if (!rejected.ok) throw new Error("expected rejection")
    expect(rejected.run.status).toBe("Failed")
    expect(rejected.run.failure?.message).toContain("error rate too high")
    expect(statuses(rejected.run)).toMatchObject({
      "approve-prod": "Failed",
      "deploy-prod-us": "Skipped",
      notify: "Skipped",
    })
    expect(rejected.run.finishedAt).toBeDefined()
  })

  it("resolves seeded gate decisions on their own", () => {
    const run = settleRun(
      instantiateRun(
        spec({
          pipeline: cd,
          id: "run-test-auto",
          gateDecisions: {
            "approve-prod": {
              status: "Approved",
              by: [{ userId: "u-004" }],
              waitSec: 1800,
            },
          },
        })
      )
    )
    expect(run.status).toBe("Succeeded")
    const gate = getRunJob(run, "approve-prod")!
    expect(gate.elapsedSec).toBe(1800)
    expect(gate.approvals[0].userId).toBe("u-004")
    expect(run.durationSec).toBeGreaterThan(1800)
  })

  it("cancels running jobs and reports the runners to free", () => {
    const running = advanceRun(instantiateRun(spec()), 60)
    const held = runJobs(running)
      .filter((j) => j.status === "Running")
      .map((j) => j.runnerId)
    const { run, releasedRunnerIds } = cancelRunTransition(running)
    expect(run.status).toBe("Canceled")
    expect(run.finishedAt).toBeDefined()
    expect(releasedRunnerIds).toEqual(held)
    expect(
      runJobs(run).every((j) =>
        ["Canceled", "Skipped", "Succeeded"].includes(j.status)
      )
    ).toBe(true)
    expect(cancelRunTransition(run).run).toBe(run)
  })

  it("passes a transient failure on retry and repeats a real one", () => {
    const flaky = settleRun(
      instantiateRun(spec({ failure: { category: "Flaky test" } }))
    )
    const retry = settleRun(
      instantiateRun(
        rerunSpec(flaky, ci, {
          id: "run-test-2",
          number: flaky.number,
          queuedAt: flaky.finishedAt!,
          onDefaultBranch: true,
        })
      )
    )
    expect(retry.status).toBe("Succeeded")
    expect(retry.attempt).toBe(2)
    expect(retry.retryOf).toBe(flaky.id)
    expect(retry.number).toBe(flaky.number)

    const broken = settleRun(
      instantiateRun(
        spec({ id: "run-test-3", failure: { category: "Test failure" } })
      )
    )
    const again = settleRun(
      instantiateRun(
        rerunSpec(broken, ci, {
          id: "run-test-4",
          number: broken.number,
          queuedAt: broken.finishedAt!,
          failedOnly: true,
          onDefaultBranch: true,
        })
      )
    )
    expect(again.status).toBe("Failed")
    expect(again.failure?.testName).toBe(broken.failure?.testName)
    // Jobs that passed are carried over, not re-executed.
    expect(getRunJob(again, "lint")!.reusedFromRunId).toBe(broken.id)
  })
})

describe("pure deployment helpers", () => {
  const env = (id: string) => cicdEnvironments.find((e) => e.id === id)!
  const clean = {
    ...getArtifact(
      pipelineRuns.find(
        (r) => r.pipelineId === "pl-support-triage-cd" && r.sourceArtifactId
      )!.sourceArtifactId
    )!,
    signed: true,
    slsaLevel: 3 as const,
    quarantined: false,
    vulnerabilities: [],
  }
  const base = {
    gates: policyGates,
    freezeWindows: cicdFreezeWindows,
    at: NOW,
  }

  it("matches branch patterns", () => {
    expect(branchAllowed("anything", [])).toBe(true)
    expect(branchAllowed("main", ["main"])).toBe(true)
    expect(branchAllowed("feat/x", ["main"])).toBe(false)
    expect(branchAllowed("release/2.1", ["main", "release/**"])).toBe(true)
    expect(branchAllowed("hotfix-1", ["hotfix*"])).toBe(true)
  })

  it("refuses a locked environment before anything else", () => {
    const reason = checkDeployment({
      ...base,
      env: env("env-agents-prod-eu"),
      artifact: clean,
    })
    expect(reason?.kind).toBe("locked")
    expect(describeBlocked(reason!)).toContain("locked by")
    // Even an emergency rollback respects the lock.
    expect(
      checkDeployment({
        ...base,
        env: env("env-agents-prod-eu"),
        artifact: clean,
        emergency: true,
      })?.kind
    ).toBe("locked")
  })

  it("refuses a frozen environment unless the change has an exception", () => {
    const portal = artifactStore
      .get()
      .find(
        (a) =>
          a.repoId === "repo-payments-svc" &&
          a.version === "v2.14.1" &&
          a.type === "Container image"
      )!
    const frozen = checkDeployment({
      ...base,
      env: env("env-svc-prod"),
      artifact: portal,
    })
    expect(frozen).toMatchObject({
      kind: "frozen",
      windowId: "frz-quarter-close",
    })
    expect(
      checkDeployment({
        ...base,
        env: env("env-svc-prod"),
        artifact: portal,
        changeNumber: "CHG0031118",
      })
    ).toBeUndefined()
    // Turning the gate down to a warning lifts the block.
    const relaxed = policyGates.map((g) =>
      g.id === "gate-freeze-window"
        ? {
            ...g,
            enforcement: { ...g.enforcement, production: "warn" as const },
          }
        : g
    )
    expect(
      checkDeployment({
        ...base,
        gates: relaxed,
        env: env("env-svc-prod"),
        artifact: portal,
      })?.kind
    ).toBe("policy")
  })

  it("refuses disallowed branches, quarantined and vulnerable artifacts", () => {
    expect(
      checkDeployment({
        ...base,
        env: env("env-agents-prod-us"),
        artifact: clean,
        branch: "feat/experiment",
      })
    ).toMatchObject({ kind: "branch-not-allowed", branch: "feat/experiment" })
    const quarantined = artifactStore.get().find((a) => a.quarantined)!
    expect(
      checkDeployment({
        ...base,
        env: env("env-svc-staging"),
        artifact: quarantined,
      })
    ).toMatchObject({
      kind: "artifact-quarantined",
      artifactId: quarantined.id,
    })
    expect(
      checkDeployment({
        ...base,
        env: env("env-agents-staging"),
        artifact: { ...quarantined, quarantined: false },
      })
    ).toMatchObject({ kind: "policy", gateId: "gate-vuln-critical" })
    expect(
      checkDeployment({
        ...base,
        env: env("env-agents-staging"),
        artifact: { ...clean, signed: false },
      })
    ).toMatchObject({ kind: "policy", gateId: "gate-signed-artifact" })
    expect(
      checkDeployment({
        ...base,
        env: env("env-agents-staging"),
        artifact: clean,
        branch: "main",
      })
    ).toBeUndefined()
  })

  it("rolls a standalone deployment out to Succeeded", () => {
    const dep = {
      ...deploymentStore.get()[0],
      id: "dep-9001",
      runId: undefined,
      status: "In progress" as const,
      durationSec: 0,
      progressPct: 0,
      finishedAt: undefined,
    }
    const total = standaloneDeploySec(dep)
    const half = advanceDeployment(dep, total / 2, NOW.toISOString())
    expect(half.status).toBe("In progress")
    expect(half.progressPct).toBeGreaterThan(30)
    const done = advanceDeployment(half, total, NOW.toISOString())
    expect(done).toMatchObject({
      status: "Succeeded",
      progressPct: 100,
      durationSec: total,
      finishedAt: NOW.toISOString(),
    })
    expect(advanceDeployment(done, 10, NOW.toISOString())).toBe(done)
    // Deployments owned by a run follow their job, not this clock.
    const owned = { ...dep, runId: "run-1" }
    expect(advanceDeployment(owned, 999, NOW.toISOString())).toBe(owned)
  })
})

describe("engine", () => {
  beforeEach(() => {
    engineConfig.autoStart = false
    resetEngine()
  })

  const finish = (runId: string, max = 400) => {
    for (let i = 0; i < max; i++) {
      const run = runStore.get().find((r) => r.id === runId)!
      if (!isRunActive(run) || isParked(run)) return run
      tickEngine()
      if (!isEngineBusy()) break
    }
    return runStore.get().find((r) => r.id === runId)!
  }

  it("advances the seeded in-flight runs and frees their runners", () => {
    const live = runStore.get().filter((r) => r.status === "Running")
    expect(live.length).toBeGreaterThan(0)
    const before = engineNow().getTime()
    tickEngine(200)
    expect(engineNow().getTime()).toBeGreaterThan(before)
    for (const seeded of live) {
      const run = runStore.get().find((r) => r.id === seeded.id)!
      expect(
        run.status === "Waiting approval" || !isRunActive(run),
        `${run.id} ${run.status}`
      ).toBe(true)
    }
    expect(
      runnerStore.get().filter((r) => r.status === "Busy"),
      "no runner is left busy"
    ).toHaveLength(0)
    // The IT Helpdesk candidate reached staging and now waits at the gate.
    const cdRun = runStore
      .get()
      .find((r) => r.pipelineId === "pl-it-helpdesk-cd" && isRunActive(r))!
    expect(cdRun.status).toBe("Waiting approval")
    const staging = deploymentStore
      .get()
      .find((d) => d.runId === cdRun.id && d.envId === "env-agents-staging")!
    expect(staging.status).toBe("Succeeded")
    expect(
      environmentStore.get().find((e) => e.id === "env-agents-staging")!
        .currentDeploymentId
    ).toBe(staging.id)
    expect(
      deploymentStore
        .get()
        .find((d) => d.runId === cdRun.id && d.envId === "env-agents-prod-us")
        ?.status
    ).toBe("Waiting approval")
  })

  it("starts a run, takes runners, publishes an artifact and deploys to dev", () => {
    const audits = auditStore.get().length
    const artifactsBefore = artifactStore.get().length
    const result = startRun("pl-ops-analyst-ci", { outcome: "success" })
    if (!result.ok) throw new Error(describeBlocked(result.blocked))
    const { value: queued } = result
    expect(queued.status).toBe("Queued")
    expect(queued.trigger).toEqual({ kind: "manual", actorId: "u-001" })
    expect(runStore.get()[0].id).toBe(queued.id)
    expect(Number(queued.id.slice(4))).toBe(
      Math.max(...pipelineRuns.map((r) => Number(r.id.slice(4)))) + 1
    )
    expect(auditStore.get().length).toBe(audits + 1)
    expect(auditStore.get().at(-1)).toMatchObject({
      source: "cicd",
      action: "cicd.run.started",
    })

    tickEngine(2)
    const running = runStore.get().find((r) => r.id === queued.id)!
    expect(running.status).toBe("Running")
    const held = runnerStore.get().filter((r) => r.currentRunId === queued.id)
    expect(held.length).toBeGreaterThan(0)
    for (const r of held) {
      expect(r.status).toBe("Busy")
      expect(getRunJob(running, r.currentJobId!)?.status).toBe("Running")
    }

    const done = finish(queued.id)
    expect(done.status).toBe("Succeeded")
    expect(runnerStore.get().some((r) => r.currentRunId === queued.id)).toBe(
      false
    )
    expect(artifactStore.get().length).toBeGreaterThan(artifactsBefore)
    expect(
      artifactStore.get().filter((a) => a.runId === queued.id)
    ).toHaveLength(1)
    const artifact = artifactStore.get().find((a) => a.runId === queued.id)!
    expect(done.artifactIds).toEqual([artifact.id])
    const dep = deploymentStore.get().find((d) => d.runId === queued.id)!
    expect(dep).toMatchObject({
      envId: "env-agents-dev",
      status: "Succeeded",
      artifactId: artifact.id,
    })
    expect(done.deploymentId).toBe(dep.id)
    expect(
      environmentStore.get().find((e) => e.id === "env-agents-dev")!
        .currentDeploymentId
    ).toBe(dep.id)
    expect(
      artifactStore.get().find((a) => a.id === artifact.id)!.deployedEnvIds
    ).toContain("env-agents-dev")
  })

  it("refuses unknown and paused pipelines, and forces a failure on demand", () => {
    expect(startRun("pl-nope")).toMatchObject({
      ok: false,
      blocked: { kind: "not-found", what: "pipeline" },
    })
    const paused = startRun("pl-platform-drift")
    expect(paused).toMatchObject({
      ok: false,
      blocked: { kind: "pipeline-paused" },
    })
    if (!paused.ok) expect(describeBlocked(paused.blocked)).toContain("paused")

    const result = startRun("pl-portal-web-ci", {
      branch: "feat/demo",
      outcome: "failure",
      failure: { category: "Build error" },
    })
    if (!result.ok) throw new Error("expected a run")
    const done = finish(result.value.id)
    expect(done.status).toBe("Failed")
    expect(done.failure?.category).toBe("Build error")

    const retried = rerunRun(done.id, { failedOnly: true })
    if (!retried.ok) throw new Error("expected a retry")
    expect(retried.value).toMatchObject({
      attempt: 2,
      retryOf: done.id,
      number: done.number,
    })
    expect(finish(retried.value.id).status).toBe("Failed")
    expect(rerunRun(retried.value.id + "x")).toMatchObject({ ok: false })
  })

  it("cancels a superseded run on the same branch and frees its runners", () => {
    const first = startRun("pl-change-risk-ci", {
      branch: "feat/a",
      outcome: "success",
    })
    if (!first.ok) throw new Error("expected a run")
    tickEngine(3)
    expect(
      runnerStore.get().some((r) => r.currentRunId === first.value.id)
    ).toBe(true)
    const second = startRun("pl-change-risk-ci", {
      branch: "feat/a",
      outcome: "success",
    })
    if (!second.ok) throw new Error("expected a run")
    expect(runStore.get().find((r) => r.id === first.value.id)!.status).toBe(
      "Canceled"
    )
    expect(
      runnerStore.get().some((r) => r.currentRunId === first.value.id)
    ).toBe(false)
    expect(cancelRun(first.value.id)).toMatchObject({
      ok: false,
      blocked: { kind: "run-not-active" },
    })
    expect(cancelRun(second.value.id)).toMatchObject({ ok: true })
  })

  it("approves the waiting payments hotfix and ships it to production", () => {
    const run = runStore
      .get()
      .find(
        (r) =>
          r.pipelineId === "pl-payments-svc-cd" &&
          r.status === "Waiting approval"
      )!
    const dep = deploymentStore
      .get()
      .find((d) => d.runId === run.id && d.status === "Waiting approval")!
    expect(dep).toMatchObject({ envId: "env-svc-prod", requiredApprovals: 2 })
    expect(dep.approvals).toHaveLength(1)

    // The person who triggered it may not approve; the change manager already has.
    expect(
      approveGate(run.id, "approve-prod", { userId: "u-011" })
    ).toMatchObject({ ok: false, blocked: { kind: "self-approval" } })
    expect(approveDeployment(dep.id, { userId: "u-004" })).toMatchObject({
      ok: false,
      blocked: { kind: "already-decided" },
    })

    const approved = approveDeployment(dep.id, { comment: "Second approval." })
    if (!approved.ok) throw new Error(describeBlocked(approved.blocked))
    expect(approved.value.approvals).toHaveLength(2)
    const done = finish(run.id)
    expect(done.status).toBe("Succeeded")
    const shipped = deploymentStore.get().find((d) => d.id === dep.id)!
    expect(shipped.status).toBe("Succeeded")
    expect(shipped.changeNumber).toBe("CHG0031118")
    expect(
      environmentStore.get().find((e) => e.id === "env-svc-prod")!
        .currentDeploymentId
    ).toBe(dep.id)
    expect(approveDeployment(dep.id)).toMatchObject({
      ok: false,
      blocked: { kind: "not-waiting" },
    })
  })

  it("holds a deploy job while its environment is locked", () => {
    const run = runStore
      .get()
      .find(
        (r) =>
          r.pipelineId === "pl-change-risk-cd" &&
          r.status === "Waiting approval"
      )!
    const approved = approveGate(run.id, "approve-prod")
    expect(approved).toMatchObject({ ok: true, value: { opened: true } })
    tickEngine(120)
    const held = runStore.get().find((r) => r.id === run.id)!
    expect(held.status).toBe("Running")
    expect(statusesOf(held)).toMatchObject({
      "deploy-prod-us": "Succeeded",
      "deploy-prod-eu": "Queued",
    })
    expect(unlockEnvironment("env-agents-prod-eu")).toMatchObject({ ok: true })
    expect(finish(run.id).status).toBe("Succeeded")
    expect(unlockEnvironment("env-agents-prod-eu")).toMatchObject({
      ok: false,
      blocked: { kind: "not-locked" },
    })
  })

  it("rejects a gate and cancels the deployment behind it", () => {
    const run = runStore
      .get()
      .find(
        (r) =>
          r.pipelineId === "pl-change-risk-cd" &&
          r.status === "Waiting approval"
      )!
    const dep = deploymentStore
      .get()
      .find((d) => d.runId === run.id && d.status === "Waiting approval")!
    const rejected = rejectDeployment(dep.id, { comment: "Not this week." })
    expect(rejected).toMatchObject({ ok: true, value: { status: "Canceled" } })
    expect(runStore.get().find((r) => r.id === run.id)!.status).toBe("Failed")
    expect(rejectGate(run.id, "approve-prod")).toMatchObject({
      ok: false,
      blocked: { kind: "not-waiting" },
    })
  })

  it("promotes into an environment, respecting locks, freezes and approvals", () => {
    const image = artifactStore
      .get()
      .find(
        (a) =>
          a.repoId === "repo-support-triage" &&
          a.type === "Container image" &&
          !a.deployedEnvIds.includes("env-agents-staging")
      )!
    expect(
      startDeployment("env-agents-prod-eu", { artifactId: image.id })
    ).toMatchObject({ ok: false, blocked: { kind: "locked" } })
    const portal = artifactStore
      .get()
      .find(
        (a) => a.repoId === "repo-portal-web" && a.type === "Container image"
      )!
    expect(
      startDeployment("env-svc-prod", { artifactId: portal.id })
    ).toMatchObject({ ok: false, blocked: { kind: "frozen" } })
    expect(startDeployment("env-nope", { artifactId: image.id })).toMatchObject(
      { ok: false, blocked: { kind: "not-found", what: "environment" } }
    )

    // Staging needs no approval: it rolls straight out.
    const staged = startDeployment("env-agents-staging", {
      artifactId: image.id,
    })
    if (!staged.ok) throw new Error(describeBlocked(staged.blocked))
    expect(staged.value.status).toBe("In progress")
    tickEngine(30)
    expect(
      deploymentStore.get().find((d) => d.id === staged.value.id)!.status
    ).toBe("Succeeded")
    expect(
      environmentStore.get().find((e) => e.id === "env-agents-staging")!
        .currentDeploymentId
    ).toBe(staged.value.id)

    // Production needs one approval from someone else.
    const prod = startDeployment("env-agents-prod-us", {
      version: image.version,
      repoId: image.repoId,
    })
    if (!prod.ok) throw new Error(describeBlocked(prod.blocked))
    expect(prod.value.status).toBe("Waiting approval")
    expect(approveDeployment(prod.value.id)).toMatchObject({
      ok: false,
      blocked: { kind: "self-approval" },
    })
    expect(approveDeployment(prod.value.id, { userId: "u-004" })).toMatchObject(
      { ok: true, value: { status: "In progress" } }
    )
    tickEngine(30)
    expect(
      environmentStore.get().find((e) => e.id === "env-agents-prod-us")!
        .currentDeploymentId
    ).toBe(prod.value.id)
  })

  it("rolls an environment back and locks and unlocks it", () => {
    const envId = "env-agents-prod-us"
    const history = deploymentStore
      .get()
      .filter((d) => d.envId === envId && d.status === "Succeeded")
    const current = history[0]
    const target = history.find(
      (d) => d.repoId === current.repoId && d.id !== current.id
    )!
    expect(rollbackEnvironment(envId, current.id)).toMatchObject({
      ok: false,
      blocked: { kind: "nothing-to-roll-back" },
    })
    const rolled = rollbackEnvironment(envId, target.id, {
      reason: "Quality regression on the canary.",
    })
    if (!rolled.ok) throw new Error(describeBlocked(rolled.blocked))
    expect(rolled.value).toMatchObject({
      rollbackOf: current.id,
      version: target.version,
      status: "In progress",
    })
    expect(deploymentStore.get().find((d) => d.id === current.id)!.status).toBe(
      "Rolled back"
    )
    tickEngine(30)
    expect(
      environmentStore.get().find((e) => e.id === envId)!.currentDeploymentId
    ).toBe(rolled.value.id)

    const locked = lockEnvironment(envId, { reason: "Investigating." })
    expect(locked).toMatchObject({
      ok: true,
      value: { lock: { lockedById: "u-001", reason: "Investigating." } },
    })
    expect(lockEnvironment(envId, { reason: "Again." })).toMatchObject({
      ok: false,
      blocked: { kind: "already-locked" },
    })
    expect(rollbackEnvironment(envId, target.id)).toMatchObject({
      ok: false,
      blocked: { kind: "locked" },
    })
    expect(unlockEnvironment(envId)).toMatchObject({ ok: true })
    expect(
      auditStore
        .get()
        .slice(-3)
        .map((e) => e.action)
    ).toEqual([
      "cicd.environment.rolled_back",
      "cicd.environment.locked",
      "cicd.environment.unlocked",
    ])
  })

  it("fails a deploy run at verify when a gate would block what it ships", () => {
    const result = startRun("pl-portal-web-cd", { outcome: "success" })
    if (!result.ok) throw new Error("expected a run")
    const done = finish(result.value.id)
    expect(done.status).toBe("Failed")
    expect(done.failure).toMatchObject({
      category: "Policy gate",
      jobId: "verify",
      gateId: "gate-freeze-window",
    })
    // Relaxing the gate on the Controls page lets the next run through to the gate.
    gateStore.patch("gate-freeze-window", {
      enforcement: {
        production: "warn",
        staging: "off",
        development: "off",
        shadow: "off",
      },
    })
    const next = startRun("pl-portal-web-cd", { outcome: "success" })
    if (!next.ok) throw new Error("expected a run")
    expect(finish(next.value.id).status).toBe("Waiting approval")
  })
})

function statusesOf(run: PipelineRun) {
  return Object.fromEntries(runJobs(run).map((j) => [j.id, j.status]))
}
