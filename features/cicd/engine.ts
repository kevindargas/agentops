import * as React from "react"

import { recordAudit } from "@/features/agentops/audit/audit-store"
import {
  activeFreezeFor,
  advanceRun,
  approveGateTransition,
  cancelRunTransition,
  cicdHash,
  commitsIncludedFor,
  currentDeploymentFor,
  deploymentsForRun,
  getRunJob,
  hasFreezeException,
  imageDigestFor,
  instantiateRun,
  isRunActive,
  poolIdForLabel,
  rejectGateTransition,
  rerunSpec,
  reservedRunIds,
  runJobs,
  shaFor,
  strategyFor,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type DeployStrategy,
  type EnvironmentLock,
  type GateBlockedReason,
  type PipelineRun,
  type PlannedFailure,
  type PolicyGate,
  type RunJob,
  type RunLinks,
  type Runner,
  type RunSpec,
  type RunTriggerKind,
  type SimHooks,
} from "@/lib/data/cicd"
import { clock } from "@/lib/data/seed"
import { currentUser, getUser } from "@/lib/data/users"
import { createStore } from "@/lib/store"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  gateStore,
  pipelineStore,
  repoStore,
  resetCicdStores,
  runnerPoolStore,
  runnerStore,
  runStore,
} from "./store"

/**
 * Client-side CI/CD simulation.
 *
 * Pages never mutate run, runner, deployment or environment state by hand:
 * they call the functions below, which keep the stores consistent with each
 * other and append to the audit log. A module-scoped timer (not a React
 * effect) advances every in-flight run on an accelerated clock:
 * `ENGINE_SPEED` pipeline-seconds pass per real second, so a six-minute
 * pipeline finishes in about half a minute.
 *
 * Every function that can be refused returns `EngineResult<T>`: either
 * `{ ok: true, value }` or `{ ok: false, blocked }` with a typed reason.
 * Nothing throws. `describeBlocked(reason)` turns a reason into a sentence.
 *
 * The pure pieces (`checkDeployment`, `advanceDeployment`, `branchAllowed`,
 * and the run transitions re-exported from `lib/data/cicd`) are separate from
 * the timer so they can be unit tested.
 */

/* -------------------------------------------------------------------------- */
/* Clock                                                                       */
/* -------------------------------------------------------------------------- */

/** Real milliseconds between ticks. */
export const ENGINE_TICK_MS = 1000
/** Pipeline seconds that pass per tick. */
export const ENGINE_SPEED = 12

/** Set `autoStart` to false in tests to drive the engine with `tickEngine()`. */
export const engineConfig = { autoStart: true }

const clockStore = createStore<{ elapsedMs: number; running: boolean }>({
  elapsedMs: 0,
  running: false,
})

/** The demo clock plus the time the simulation has advanced this session. */
export function engineNow(): Date {
  return new Date(clock().getTime() + clockStore.get().elapsedMs)
}

/**
 * `engineNow()` as a hook: re-renders on every tick. Pass it as the `base` of
 * `timeAgo(iso, base)` and use it for live "elapsed" counters, because
 * in-session timestamps are later than the frozen `NOW`.
 */
export function useEngineNow(): Date {
  const { elapsedMs } = clockStore.use()
  return React.useMemo(
    () => new Date(clock().getTime() + elapsedMs),
    [elapsedMs]
  )
}

/** True while the timer is ticking (something is in flight). */
export function useEngineRunning(): boolean {
  return clockStore.use().running
}

/* -------------------------------------------------------------------------- */
/* Result types                                                                */
/* -------------------------------------------------------------------------- */

export type CicdBlockedReason =
  | {
      kind: "not-found"
      what:
        "pipeline" | "run" | "job" | "environment" | "artifact" | "deployment"
      id: string
    }
  | { kind: "pipeline-paused"; pipelineId: string; reason?: string }
  | { kind: "run-not-active"; runId: string; status: string }
  | { kind: "run-still-active"; runId: string; status: string }
  | { kind: "not-waiting"; status: string }
  | { kind: "self-approval"; userId: string }
  | { kind: "already-decided"; userId: string }
  | { kind: "locked"; envId: string; lock: EnvironmentLock }
  | {
      kind: "frozen"
      envId: string
      windowId: string
      windowName: string
      until: string
    }
  | {
      kind: "branch-not-allowed"
      envId: string
      branch: string
      allowed: string[]
    }
  | { kind: "artifact-quarantined"; artifactId: string; reason?: string }
  | { kind: "policy"; gateId: string; gateName: string; detail: string }
  | { kind: "already-locked"; envId: string; lock: EnvironmentLock }
  | { kind: "not-locked"; envId: string }
  | { kind: "nothing-to-roll-back"; envId: string }

export type EngineResult<T> =
  { ok: true; value: T } | { ok: false; blocked: CicdBlockedReason }

const ok = <T>(value: T): EngineResult<T> => ({ ok: true, value })
const blocked = <T = never>(reason: CicdBlockedReason): EngineResult<T> => ({
  ok: false,
  blocked: reason,
})

const userName = (id: string) => getUser(id)?.name ?? id

/** One sentence explaining a refusal, for toasts and inline notices. */
export function describeBlocked(reason: CicdBlockedReason): string {
  switch (reason.kind) {
    case "not-found":
      return `The ${reason.what} ${reason.id} no longer exists.`
    case "pipeline-paused":
      return reason.reason
        ? `The pipeline is paused: ${reason.reason}`
        : "The pipeline is paused. Resume it to start a run."
    case "run-not-active":
      return `The run already finished (${reason.status}).`
    case "run-still-active":
      return `The run is still ${reason.status.toLowerCase()}. Cancel it or wait for it to finish.`
    case "not-waiting":
      return `Nothing is waiting on approval here (${reason.status}).`
    case "self-approval":
      return `${userName(reason.userId)} triggered this change and cannot approve it.`
    case "already-decided":
      return `${userName(reason.userId)} has already approved this.`
    case "locked":
      return `The environment is locked by ${userName(reason.lock.lockedById)}: ${reason.lock.reason}`
    case "frozen":
      return `The environment is inside the freeze window "${reason.windowName}".`
    case "branch-not-allowed":
      return `Branch ${reason.branch} may not deploy here. Allowed: ${reason.allowed.join(", ")}.`
    case "artifact-quarantined":
      return reason.reason ?? "The artifact is quarantined."
    case "policy":
      return `Blocked by the gate "${reason.gateName}": ${reason.detail}`
    case "already-locked":
      return `The environment is already locked by ${userName(reason.lock.lockedById)}.`
    case "not-locked":
      return "The environment is not locked."
    case "nothing-to-roll-back":
      return "There is no earlier successful deployment to roll back to."
  }
}

/* -------------------------------------------------------------------------- */
/* Pure helpers                                                                */
/* -------------------------------------------------------------------------- */

/** Glob match for protection rules: exact name, `prefix/**` or `prefix*`. */
export function branchAllowed(branch: string, patterns: string[]) {
  if (!patterns.length) return true
  return patterns.some((p) => {
    if (p.endsWith("/**")) return branch.startsWith(p.slice(0, -2))
    if (p.endsWith("*")) return branch.startsWith(p.slice(0, -1))
    return p === branch
  })
}

export interface DeploymentCheckInput {
  env: CicdEnvironment
  artifact: Artifact
  /** Branch the artifact was built from. */
  branch?: string
  changeNumber?: string
  pipelineId?: string
  gates: PolicyGate[]
  freezeWindows: CicdFreezeWindow[]
  at: Date
  /** Rollbacks skip the freeze, branch and policy checks; never the lock. */
  emergency?: boolean
}

/**
 * Why a deployment may not start, or `undefined` when it may. Checks, in
 * order: environment lock, freeze window (unless the change or pipeline has
 * an exception), allowed branches, quarantine, then the gates enforced on the
 * environment's tier (critical vulnerabilities, signature, provenance, change
 * ticket for PCI-scoped production).
 */
export function checkDeployment(
  input: DeploymentCheckInput
): CicdBlockedReason | undefined {
  const { env, artifact, gates } = input
  if (env.lock) return { kind: "locked", envId: env.id, lock: env.lock }
  if (input.emergency) return undefined
  const enforced = (id: string) => {
    const gate = gates.find((g) => g.id === id)
    return gate && gate.enforcement[env.tier] === "enforce" ? gate : undefined
  }
  const exempt = (gate: PolicyGate) =>
    gate.exemptions.some(
      (x) =>
        (x.targetId === artifact.repoId || x.targetId === input.pipelineId) &&
        x.expiresAt > input.at.toISOString()
    )
  const freeze = activeFreezeFor(env.id, input.freezeWindows, input.at)
  if (
    freeze &&
    enforced("gate-freeze-window") &&
    !hasFreezeException(freeze, {
      changeNumber: input.changeNumber,
      pipelineId: input.pipelineId,
    })
  )
    return {
      kind: "frozen",
      envId: env.id,
      windowId: freeze.id,
      windowName: freeze.name,
      until: freeze.end,
    }
  if (
    input.branch &&
    !branchAllowed(input.branch, env.protection.allowedBranches)
  )
    return {
      kind: "branch-not-allowed",
      envId: env.id,
      branch: input.branch,
      allowed: env.protection.allowedBranches,
    }
  if (artifact.quarantined)
    return {
      kind: "artifact-quarantined",
      artifactId: artifact.id,
      reason: artifact.quarantineReason,
    }
  const policy = (gate: PolicyGate, detail: string): CicdBlockedReason => ({
    kind: "policy",
    gateId: gate.id,
    gateName: gate.name,
    detail,
  })
  const vuln = enforced("gate-vuln-critical")
  const critical = artifact.vulnerabilities.find(
    (v) => v.severity === "Critical" && v.status === "Open"
  )
  if (vuln && critical && !exempt(vuln))
    return policy(
      vuln,
      `${critical.id} in ${critical.package} ${critical.installedVersion} is open.`
    )
  const signed = enforced("gate-signed-artifact")
  if (signed && !artifact.signed && !exempt(signed))
    return policy(signed, "The artifact carries no verifiable signature.")
  const provenance = enforced("gate-provenance")
  if (provenance && artifact.slsaLevel < 2 && !exempt(provenance))
    return policy(
      provenance,
      `Provenance is SLSA level ${artifact.slsaLevel}; level 2 is required.`
    )
  const change = enforced("gate-change-ticket")
  if (
    change &&
    env.tier === "production" &&
    artifact.repoId === "repo-payments-svc" &&
    !input.changeNumber &&
    !exempt(change)
  )
    return policy(
      change,
      "Payments is PCI-scoped: link an approved change request."
    )
  return undefined
}

/** Seconds a deployment started from the Environments page takes to roll out. */
export function standaloneDeploySec(dep: Pick<CicdDeployment, "id">) {
  return 70 + (cicdHash(dep.id) % 140)
}

/**
 * Advance a deployment that is not driven by a run (promotion, rollback) by
 * `dtSec`. Deployments owned by a run follow their deploy job instead.
 */
export function advanceDeployment(
  dep: CicdDeployment,
  dtSec: number,
  nowIso: string
): CicdDeployment {
  if (dep.status !== "In progress" || dep.runId) return dep
  const total = standaloneDeploySec(dep)
  const elapsed = Math.min(total, dep.durationSec + dtSec)
  if (elapsed >= total)
    return {
      ...dep,
      status: "Succeeded",
      durationSec: total,
      progressPct: 100,
      finishedAt: nowIso,
    }
  return {
    ...dep,
    durationSec: elapsed,
    progressPct: Math.min(99, Math.round((elapsed / total) * 100)),
  }
}

/** A run that only waits on a human: nothing for the timer to advance. */
export function isParked(run: PipelineRun) {
  return (
    run.status === "Waiting approval" &&
    !runJobs(run).some(
      (j) => j.plan.autoDecision && j.status === "Waiting approval"
    )
  )
}

/** The moment a run's own clock has reached, in ms. */
export function runClockMs(run: PipelineRun) {
  return run.startedAt
    ? new Date(run.startedAt).getTime() + run.durationSec * 1000
    : new Date(run.queuedAt).getTime() + run.queueSec * 1000
}

/* -------------------------------------------------------------------------- */
/* Audit                                                                       */
/* -------------------------------------------------------------------------- */

export interface CicdAuditDraft {
  /** Dotted verb under `cicd.`, e.g. `cicd.run.started`. */
  action: string
  target: { kind: string; id: string; label: string; href: string }
  summary: string
  before?: string
  after?: string
  reason?: string
  /** Defaults to the signed-in sample user. */
  actorId?: string
}

/**
 * Append one CI/CD event to the shared audit log (source `cicd`). The engine
 * calls it for every mutation it performs; pages call it for the edits they
 * make directly on a store (pause a pipeline, change a gate, rotate a secret).
 */
export function logCicd(draft: CicdAuditDraft) {
  const actor = getUser(draft.actorId) ?? currentUser
  return recordAudit({
    action: draft.action,
    source: "cicd",
    target: draft.target,
    summary: draft.summary,
    before: draft.before,
    after: draft.after,
    context: draft.reason ? { reason: draft.reason } : {},
    actor: { kind: "user", id: actor.id, name: actor.name },
  })
}

const runTarget = (run: PipelineRun) => {
  const pipeline = pipelineStore.get().find((p) => p.id === run.pipelineId)
  return {
    kind: "pipeline-run",
    id: run.id,
    label: `${pipeline?.name ?? run.pipelineId} #${run.number}`,
    href: `/cicd/runs/${run.id}`,
  }
}

const envTarget = (env: CicdEnvironment) => ({
  kind: "environment",
  id: env.id,
  label: env.name,
  href: `/cicd/environments?env=${env.id}`,
})

/* -------------------------------------------------------------------------- */
/* Store plumbing                                                              */
/* -------------------------------------------------------------------------- */

const nextNumericId = (prefix: string, ids: string[], width = 0) => {
  const max = ids.reduce(
    (m, id) => Math.max(m, Number(id.slice(prefix.length)) || 0),
    0
  )
  return `${prefix}${String(max + 1).padStart(width, "0")}`
}

/** Hooks that bind the pure simulation to the runner and environment stores. */
function runnerSession() {
  let draft: Runner[] | null = null
  const list = () => draft ?? runnerStore.get()
  const nowIso = engineNow().toISOString()
  const hooks: SimHooks = {
    acquireRunner(label, runId, jobId) {
      const poolId = poolIdForLabel(label)
      const current = list()
      const take = (id: string) => {
        draft = current.map((r) =>
          r.id === id
            ? {
                ...r,
                status: "Busy" as const,
                currentRunId: runId,
                currentJobId: jobId,
                lastSeen: nowIso,
                note: undefined,
              }
            : r
        )
        return id
      }
      const free =
        current.find((r) => r.poolId === poolId && r.status === "Idle") ??
        current.find((r) => r.poolId === poolId && r.status === "Provisioning")
      if (free) return take(free.id)
      // Autoscaled pools add a runner until they reach their maximum.
      const pool = runnerPoolStore.get().find((p) => p.id === poolId)
      const members = current.filter((r) => r.poolId === poolId)
      if (!pool?.autoscale || members.length >= pool.autoscale.max)
        return undefined
      const id = nextNumericId(
        `rnr-${poolId.replace(/^pool-/, "")}-`,
        members.map((r) => r.id),
        2
      )
      draft = [
        ...current,
        {
          id,
          poolId,
          name: id.replace(/^rnr-/, ""),
          status: "Busy",
          currentRunId: runId,
          currentJobId: jobId,
          version: members[0]?.version ?? "2.329.0",
          ip: `10.42.${20 + (cicdHash(id) % 8)}.${20 + (cicdHash(id) % 200)}`,
          lastSeen: nowIso,
          startedAt: nowIso,
          jobs24h: 0,
          utilization24hPct: 0,
          note: "Added by the autoscaler this session.",
        },
      ]
      return id
    },
    releaseRunner(runnerId) {
      draft = list().map((r) =>
        r.id === runnerId
          ? {
              ...r,
              status: r.status === "Busy" ? ("Idle" as const) : r.status,
              currentRunId: undefined,
              currentJobId: undefined,
              jobs24h: r.jobs24h + 1,
              lastSeen: nowIso,
            }
          : r
      )
    },
    deployBlocked(envId, run) {
      const reason = runDeployBlocked(envId, run)
      return reason ? describeBlocked(reason) : undefined
    },
  }
  return {
    hooks,
    commit() {
      if (draft) runnerStore.set(draft)
    },
  }
}

/** Lock or freeze that holds a run's deploy job in the queue. */
function runDeployBlocked(
  envId: string,
  run: PipelineRun
): CicdBlockedReason | undefined {
  const env = environmentStore.get().find((e) => e.id === envId)
  if (!env) return undefined
  if (env.lock) return { kind: "locked", envId, lock: env.lock }
  const freeze = activeFreezeFor(envId, freezeWindowStore.get(), engineNow())
  const gate = gateStore.get().find((g) => g.id === "gate-freeze-window")
  if (
    freeze &&
    gate?.enforcement[env.tier] === "enforce" &&
    !hasFreezeException(freeze, {
      changeNumber: run.links.changeNumber,
      pipelineId: run.pipelineId,
    })
  )
    return {
      kind: "frozen",
      envId,
      windowId: freeze.id,
      windowName: freeze.name,
      until: freeze.end,
    }
  return undefined
}

/**
 * Why a queued deploy job is not starting (environment locked or frozen), as
 * a sentence; `undefined` when it is simply waiting for a runner.
 */
export function jobBlockedReason(run: PipelineRun, job: RunJob) {
  if (job.status !== "Queued" || job.kind !== "deploy" || !job.environmentId)
    return undefined
  const reason = runDeployBlocked(job.environmentId, run)
  return reason ? describeBlocked(reason) : undefined
}

/**
 * A run with nothing the timer can move: parked at a manual gate, or every
 * job that could start is a deploy held by a lock or freeze. Held runs are
 * skipped by the tick (and do not keep the timer alive); they catch up to the
 * engine clock when the gate is decided or the environment is released.
 */
function isHeld(run: PipelineRun) {
  if (isParked(run)) return true
  if (run.status !== "Running") return false
  const jobs = runJobs(run)
  if (
    jobs.some(
      (j) =>
        j.status === "Running" ||
        (j.status === "Waiting approval" && j.plan.autoDecision)
    )
  )
    return false
  const queued = jobs.filter((j) => j.status === "Queued")
  return (
    queued.length > 0 &&
    queued.every(
      (j) =>
        j.queuedSec >= j.plan.queueSec &&
        j.kind === "deploy" &&
        !!j.environmentId &&
        !!runDeployBlocked(j.environmentId, run)
    )
  )
}

/** Artifact a run ships or built, from the artifact store. */
function artifactForRun(run: PipelineRun) {
  const list = artifactStore.get()
  return (
    list.find((a) => a.id === run.sourceArtifactId) ??
    list.find(
      (a) => run.artifactIds.includes(a.id) && a.type === "Container image"
    )
  )
}

/** Publish the image of an in-session run once its publish job succeeds. */
function publishArtifacts(run: PipelineRun) {
  if (run.artifactIds.length || run.sourceArtifactId) return
  const publish = runJobs(run).find(
    (j) =>
      j.kind === "publish" && j.status === "Succeeded" && !j.reusedFromRunId
  )
  if (!publish) return
  const list = artifactStore.get()
  const template = list.find(
    (a) => a.repoId === run.repoId && a.type === "Container image"
  )
  if (!template) return
  const sha7 = run.commit.sha.slice(0, 7)
  const version = run.version ?? `main-${sha7}`
  const id = nextNumericId(
    "art-",
    list.map((a) => a.id),
    4
  )
  const createdAt = engineNow().toISOString()
  artifactStore.add({
    ...template,
    id,
    version,
    tags: [version, sha7, `build-${run.number}`],
    digest: `sha256:${imageDigestFor(`${run.commit.sha}:${run.id}`)}`,
    pipelineId: run.pipelineId,
    runId: run.id,
    sha: run.commit.sha,
    createdAt,
    deployedEnvIds: [],
    pulls30d: 0,
    quarantined: false,
    quarantineReason: undefined,
    vulnerabilities: template.vulnerabilities.filter(
      (v) => v.severity !== "Critical"
    ),
    expiresAt: undefined,
  })
  run.artifactIds = [id]
  run.version = version
}

/** Point the environment and the artifacts at a deployment that just succeeded. */
function settleDeployment(dep: CicdDeployment) {
  const deployments = deploymentStore.get()
  environmentStore.patch(dep.envId, {
    currentDeploymentId: currentDeploymentFor(dep.envId, deployments)?.id,
  })
  artifactStore.set((list) =>
    list.map((a) => {
      if (a.repoId !== dep.repoId) return a
      const has = a.deployedEnvIds.includes(dep.envId)
      if (a.id === dep.artifactId)
        return has
          ? a
          : {
              ...a,
              deployedEnvIds: [...a.deployedEnvIds, dep.envId],
              expiresAt: undefined,
            }
      return has
        ? {
            ...a,
            deployedEnvIds: a.deployedEnvIds.filter((e) => e !== dep.envId),
          }
        : a
    })
  )
}

/**
 * Bring the deployment store in line with the deploy jobs of `runs` and
 * stamp `deploymentIds` on them. Mutates the given (freshly cloned) runs.
 */
function syncDeployments(runs: PipelineRun[]) {
  let deployments = deploymentStore.get()
  const succeeded: CicdDeployment[] = []
  let changed = false
  for (const run of runs) {
    const artifact = artifactForRun(run)
    if (!artifact) continue
    const derived = deploymentsForRun(run, {
      artifact,
      environments: environmentStore.get(),
      existing: deployments,
      nextId: () =>
        nextNumericId(
          "dep-",
          deployments.map((d) => d.id),
          4
        ),
    })
    for (const d of derived) {
      const known = deployments.find((x) => x.id === d.id)
      if (!known) {
        const fresh = {
          ...d,
          commitsIncluded: commitsIncludedFor(
            d,
            deployments,
            artifactStore.get()
          ),
        }
        deployments = [fresh, ...deployments]
        changed = true
        if (fresh.status === "Succeeded") succeeded.push(fresh)
        continue
      }
      if (
        known.status === d.status &&
        known.progressPct === d.progressPct &&
        known.approvals.length === d.approvals.length &&
        known.durationSec === d.durationSec
      )
        continue
      const merged = { ...d, commitsIncluded: known.commitsIncluded }
      deployments = deployments.map((x) => (x.id === d.id ? merged : x))
      changed = true
      if (known.status !== "Succeeded" && d.status === "Succeeded")
        succeeded.push(merged)
    }
    if (derived.length) {
      run.deploymentIds = derived.map((d) => d.id)
      run.deploymentId = derived[derived.length - 1].id
    }
  }
  if (changed) deploymentStore.set(deployments)
  for (const d of succeeded) settleDeployment(d)
}

/** Replace runs in the store by id, keeping order. */
function writeRuns(updated: PipelineRun[]) {
  if (!updated.length) return
  const byId = new Map(updated.map((r) => [r.id, r]))
  runStore.set((list) => list.map((r) => byId.get(r.id) ?? r))
}

/** Advance one run to the engine clock so a decision lands at the right time. */
function catchUp(run: PipelineRun, hooks: SimHooks) {
  const dt = (engineNow().getTime() - runClockMs(run)) / 1000
  return dt > 0 ? advanceRun(run, dt, hooks) : run
}

/* -------------------------------------------------------------------------- */
/* Timer                                                                       */
/* -------------------------------------------------------------------------- */

let timer: ReturnType<typeof setInterval> | undefined

function hasWork() {
  return (
    runStore.get().some((r) => isRunActive(r) && !isHeld(r)) ||
    deploymentStore.get().some((d) => d.status === "In progress" && !d.runId)
  )
}

/** True while a run or deployment is in flight that the timer can advance. */
export function isEngineBusy() {
  return hasWork()
}

/**
 * Advance the simulation by `steps` ticks. The timer calls this once a
 * second; tests call it directly.
 */
export function tickEngine(steps = 1) {
  for (let i = 0; i < steps; i++) {
    clockStore.set((s) => ({
      ...s,
      elapsedMs: s.elapsedMs + ENGINE_SPEED * 1000,
    }))
    const now = engineNow()
    const nowMs = now.getTime()
    const session = runnerSession()
    const touched: PipelineRun[] = []
    for (const run of runStore.get()) {
      if (!isRunActive(run) || isHeld(run)) continue
      const dt = (nowMs - runClockMs(run)) / 1000
      if (dt <= 0) continue
      const advanced = advanceRun(run, dt, session.hooks)
      publishArtifacts(advanced)
      touched.push(advanced)
    }
    session.commit()
    syncDeployments(touched)
    writeRuns(touched)

    const standalone = deploymentStore
      .get()
      .filter((d) => d.status === "In progress" && !d.runId)
    if (standalone.length) {
      const nowIso = now.toISOString()
      const done: CicdDeployment[] = []
      deploymentStore.set((list) =>
        list.map((d) => {
          const next = advanceDeployment(d, ENGINE_SPEED, nowIso)
          if (next !== d && next.status === "Succeeded") done.push(next)
          return next
        })
      )
      for (const d of done) settleDeployment(d)
    }
  }
  if (!hasWork()) stopEngine()
}

/**
 * Start the timer if something is in flight. Called automatically when a
 * component first subscribes to a live store and after every engine action;
 * safe to call repeatedly. No-op on the server.
 */
export function startEngine() {
  if (timer || typeof window === "undefined" || !engineConfig.autoStart) return
  if (!hasWork()) return
  timer = setInterval(() => tickEngine(), ENGINE_TICK_MS)
  clockStore.set((s) => ({ ...s, running: true }))
}

export function stopEngine() {
  if (timer) clearInterval(timer)
  timer = undefined
  if (clockStore.get().running)
    clockStore.set((s) => ({ ...s, running: false }))
}

/** Return every CI/CD store and the engine clock to the seed. */
export function resetEngine() {
  stopEngine()
  resetCicdStores()
  clockStore.set({ elapsedMs: 0, running: false })
}

/* -------------------------------------------------------------------------- */
/* Runs                                                                        */
/* -------------------------------------------------------------------------- */

export interface StartRunOptions {
  /** Defaults to the repository's default branch. */
  branch?: string
  variables?: Record<string, string>
  /** Defaults to the signed-in sample user. */
  actorId?: string
  /** Defaults to `manual`. */
  trigger?: RunTriggerKind
  /**
   * `auto` (default) succeeds, except for the fourth run started in a session
   * and every fifth after it, which fail in a realistic way; `success` and
   * `failure` force the outcome. A deploy run that a policy gate blocks fails
   * at verify whatever this says.
   */
  outcome?: "auto" | "success" | "failure"
  /** Failure to plan when the outcome is a failure. */
  failure?: PlannedFailure
  /** Artifact a deploy pipeline ships. Defaults to the repo's newest image. */
  artifactId?: string
  links?: RunLinks
}

const protectedBranch = (branch: string, defaultBranch: string) =>
  branch === defaultBranch ||
  branch.startsWith("release/") ||
  branch.startsWith("hotfix/")

function requiredApprovalsFor(pipelineId: string) {
  const pipeline = pipelineStore.get().find((p) => p.id === pipelineId)
  const envs = environmentStore.get()
  return Object.fromEntries(
    (pipeline?.stages ?? [])
      .flatMap((s) => s.jobs)
      .filter((j) => j.manual)
      .map((j) => [
        j.id,
        Math.max(
          1,
          envs.find((e) => e.id === j.environmentId)?.protection
            .requiredApprovals ?? 1
        ),
      ])
  )
}

/**
 * Queue a new run of a pipeline. The run starts within a tick, takes idle
 * runners (marking them Busy), advances job by job to a deterministic outcome
 * and stops at manual gates as "Waiting approval". With concurrency policy
 * `cancel`, in-flight runs of the same pipeline and branch are canceled.
 *
 * Deploy pipelines verify what they ship first: a quarantined, unsigned or
 * critically vulnerable artifact, or a frozen production environment without
 * an exception, fails the run at "Verify artifact & policy" with the gate
 * that blocked it.
 */
export function startRun(
  pipelineId: string,
  opts: StartRunOptions = {}
): EngineResult<PipelineRun> {
  const pipeline = pipelineStore.get().find((p) => p.id === pipelineId)
  if (!pipeline)
    return blocked({ kind: "not-found", what: "pipeline", id: pipelineId })
  if (!pipeline.enabled)
    return blocked({
      kind: "pipeline-paused",
      pipelineId,
      reason: pipeline.pausedReason,
    })
  const repo = repoStore.get().find((r) => r.id === pipeline.repoId)
  const defaultBranch = repo?.defaultBranch ?? "main"
  const branch = opts.branch?.trim() || defaultBranch
  const actorId = opts.actorId ?? currentUser.id
  const runs = runStore.get()
  const id = nextNumericId(
    "run-",
    runs.map((r) => r.id)
  )
  const own = runs.filter((r) => r.pipelineId === pipelineId)
  const number = own.reduce((m, r) => Math.max(m, r.number), 0) + 1
  const head =
    runs.find((r) => r.repoId === pipeline.repoId && r.branch === branch) ??
    runs.find((r) => r.repoId === pipeline.repoId)
  const now = engineNow()

  let failure: PlannedFailure | undefined
  const outcome = opts.outcome ?? "auto"
  const h = cicdHash(id)
  // "auto" fails the fourth run started in a session, then every fifth after.
  const sessionIndex =
    Number(id.slice(4)) - Number(reservedRunIds(1)[0].slice(4))
  if (outcome === "failure" || (outcome === "auto" && sessionIndex % 5 === 3))
    failure = opts.failure ?? {
      category: (
        ["Test failure", "Flaky test", "Build error", "Infrastructure"] as const
      )[h % 4],
    }

  let sourceArtifact: Artifact | undefined
  let version: string | undefined
  if (pipeline.kind === "CD") {
    const list = artifactStore.get()
    sourceArtifact =
      list.find((a) => a.id === opts.artifactId) ??
      list.find(
        (a) =>
          a.repoId === pipeline.repoId &&
          a.type === "Container image" &&
          !a.quarantined
      )
    version = sourceArtifact?.version
    if (sourceArtifact) {
      const envs = environmentStore.get()
      const targets = pipeline.stages
        .flatMap((s) => s.jobs)
        .filter((j) => j.kind === "deploy" && j.environmentId)
        .map((j) => envs.find((e) => e.id === j.environmentId))
        .filter((e): e is CicdEnvironment => !!e)
      for (const env of targets) {
        const reason = checkDeployment({
          // Locks hold the deploy job in the queue instead of failing verify.
          env: { ...env, lock: undefined },
          artifact: sourceArtifact,
          changeNumber: opts.links?.changeNumber,
          pipelineId,
          gates: gateStore.get(),
          freezeWindows: freezeWindowStore.get(),
          at: now,
        })
        if (!reason) continue
        failure = {
          category: "Policy gate",
          defId: "verify",
          gateId:
            reason.kind === "policy"
              ? reason.gateId
              : reason.kind === "frozen"
                ? "gate-freeze-window"
                : reason.kind === "artifact-quarantined"
                  ? "gate-vuln-critical"
                  : undefined,
          message: describeBlocked(reason),
        }
        break
      }
    }
  }

  const spec: RunSpec = {
    id,
    pipeline,
    number,
    trigger: { kind: opts.trigger ?? "manual", actorId },
    branch,
    onDefaultBranch: protectedBranch(branch, defaultBranch),
    commit: head?.commit ?? {
      sha: shaFor(id),
      message: `Manual run of ${pipeline.name}`,
      authorId: actorId,
    },
    pullRequest: head?.branch === branch ? head.pullRequest : undefined,
    version,
    variables: opts.variables,
    links: opts.links,
    queuedAt: now.toISOString(),
    queueSec: 3 + (h % 7),
    failure,
    requiredApprovals: requiredApprovalsFor(pipelineId),
  }
  const run = instantiateRun(spec, repo?.language)
  run.sourceArtifactId = sourceArtifact?.id

  if (pipeline.concurrency.policy === "cancel")
    for (const other of own)
      if (isRunActive(other) && other.branch === branch)
        cancelRun(other.id, { actorId, superseded: id })

  runStore.add(run, "start")
  logCicd({
    action: "cicd.run.started",
    target: runTarget(run),
    summary: `Started ${pipeline.name} #${number} on ${branch}`,
    after: `${branch} @ ${run.commit.sha.slice(0, 7)}`,
    actorId,
  })
  startEngine()
  return ok(run)
}

/** Cancel a queued, running or waiting run and free its runners. */
export function cancelRun(
  runId: string,
  opts: { actorId?: string; superseded?: string } = {}
): EngineResult<PipelineRun> {
  const run = runStore.get().find((r) => r.id === runId)
  if (!run) return blocked({ kind: "not-found", what: "run", id: runId })
  if (!isRunActive(run))
    return blocked({ kind: "run-not-active", runId, status: run.status })
  const session = runnerSession()
  const { run: canceled, releasedRunnerIds } = cancelRunTransition(
    catchUp(run, session.hooks)
  )
  for (const id of releasedRunnerIds)
    session.hooks.releaseRunner?.(id, runId, "")
  session.commit()
  syncDeployments([canceled])
  writeRuns([canceled])
  logCicd({
    action: "cicd.run.canceled",
    target: runTarget(canceled),
    summary: opts.superseded
      ? `Canceled ${runTarget(canceled).label}: superseded by ${opts.superseded}`
      : `Canceled ${runTarget(canceled).label}`,
    before: run.status,
    after: "Canceled",
    actorId: opts.actorId,
  })
  return ok(canceled)
}

/**
 * Retry a finished run as a new attempt with the same run number. Transient
 * failures (flaky test, infrastructure, timeout) pass on retry; real ones
 * fail the same way. `failedOnly` keeps the jobs that succeeded.
 */
export function rerunRun(
  runId: string,
  opts: { failedOnly?: boolean; actorId?: string } = {}
): EngineResult<PipelineRun> {
  const run = runStore.get().find((r) => r.id === runId)
  if (!run) return blocked({ kind: "not-found", what: "run", id: runId })
  if (isRunActive(run))
    return blocked({ kind: "run-still-active", runId, status: run.status })
  const pipeline = pipelineStore.get().find((p) => p.id === run.pipelineId)
  if (!pipeline)
    return blocked({ kind: "not-found", what: "pipeline", id: run.pipelineId })
  const repo = repoStore.get().find((r) => r.id === pipeline.repoId)
  const actorId = opts.actorId ?? currentUser.id
  const id = nextNumericId(
    "run-",
    runStore.get().map((r) => r.id)
  )
  const spec = rerunSpec(run, pipeline, {
    id,
    number: run.number,
    queuedAt: engineNow().toISOString(),
    failedOnly: opts.failedOnly,
    actorId,
    onDefaultBranch: protectedBranch(run.branch, repo?.defaultBranch ?? "main"),
  })
  spec.requiredApprovals = requiredApprovalsFor(pipeline.id)
  const next = instantiateRun(spec, repo?.language)
  next.sourceArtifactId = run.sourceArtifactId
  // A build that already published keeps its artifact on a failed-only rerun.
  if (opts.failedOnly) next.artifactIds = [...run.artifactIds]
  runStore.add(next, "start")
  logCicd({
    action: "cicd.run.retried",
    target: runTarget(next),
    summary: `Retried ${runTarget(run).label} as attempt ${next.attempt}${opts.failedOnly ? " (failed jobs only)" : ""}`,
    before: `${run.id} · ${run.status}`,
    after: `${next.id} · attempt ${next.attempt}`,
    actorId,
  })
  startEngine()
  return ok(next)
}

const gateBlocked = (reason: GateBlockedReason, jobId: string) =>
  blocked(
    reason.kind === "not-found"
      ? { kind: "not-found", what: "job", id: jobId }
      : reason
  )

/**
 * Approve a manual gate. The gate opens once it has the approvals its
 * environment requires (`opened: true`); until then the run keeps waiting.
 * Environments with `preventSelfApproval` refuse the person who triggered the
 * run or authored the commit.
 */
export function approveGate(
  runId: string,
  jobId: string,
  decision: { userId?: string; comment?: string } = {}
): EngineResult<{ run: PipelineRun; opened: boolean }> {
  const stored = runStore.get().find((r) => r.id === runId)
  if (!stored) return blocked({ kind: "not-found", what: "run", id: runId })
  const userId = decision.userId ?? currentUser.id
  const session = runnerSession()
  const run = catchUp(stored, session.hooks)
  const job = getRunJob(run, jobId)
  const env = environmentStore.get().find((e) => e.id === job?.environmentId)
  const result = approveGateTransition(
    run,
    jobId,
    { userId, comment: decision.comment, at: engineNow().toISOString() },
    { preventSelfApproval: env?.protection.preventSelfApproval }
  )
  if (!result.ok) return gateBlocked(result.blocked, jobId)
  session.commit()
  syncDeployments([result.run])
  writeRuns([result.run])
  logCicd({
    action: "cicd.gate.approved",
    target: runTarget(result.run),
    summary: `Approved "${job?.name}" on ${runTarget(result.run).label}${env ? ` for ${env.name}` : ""}${result.opened ? "" : " (more approvals needed)"}`,
    reason: decision.comment,
    actorId: userId,
  })
  startEngine()
  return ok({ run: result.run, opened: result.opened })
}

/** Reject a manual gate: the run fails and the jobs behind the gate are skipped. */
export function rejectGate(
  runId: string,
  jobId: string,
  decision: { userId?: string; comment?: string } = {}
): EngineResult<{ run: PipelineRun; opened: boolean }> {
  const stored = runStore.get().find((r) => r.id === runId)
  if (!stored) return blocked({ kind: "not-found", what: "run", id: runId })
  const userId = decision.userId ?? currentUser.id
  const session = runnerSession()
  const run = catchUp(stored, session.hooks)
  const result = rejectGateTransition(
    run,
    jobId,
    { userId, comment: decision.comment, at: engineNow().toISOString() },
    session.hooks
  )
  if (!result.ok) return gateBlocked(result.blocked, jobId)
  session.commit()
  syncDeployments([result.run])
  writeRuns([result.run])
  logCicd({
    action: "cicd.gate.rejected",
    target: runTarget(result.run),
    summary: `Rejected "${getRunJob(run, jobId)?.name}" on ${runTarget(result.run).label}`,
    reason: decision.comment,
    actorId: userId,
  })
  return ok({ run: result.run, opened: false })
}

/* -------------------------------------------------------------------------- */
/* Deployments and environments                                                */
/* -------------------------------------------------------------------------- */

export interface StartDeploymentOptions {
  /** Artifact to deploy; or pass `version` (with `repoId` when ambiguous). */
  artifactId?: string
  version?: string
  repoId?: string
  /** Run the request comes from, recorded for context only. */
  runId?: string
  actorId?: string
  strategy?: DeployStrategy
  changeNumber?: string
  note?: string
}

const deploymentTarget = (dep: CicdDeployment, env: CicdEnvironment) => ({
  kind: "deployment",
  id: dep.id,
  label: `${dep.version} to ${env.name}`,
  href: `/cicd/environments?env=${env.id}`,
})

/**
 * Deploy (or promote) an artifact into an environment without a pipeline
 * run. Refused with a typed reason when the environment is locked or frozen,
 * the branch is not allowed, the artifact is quarantined or an enforced gate
 * fails. Otherwise the deployment is created "Waiting approval" when the
 * environment requires approvals, or "In progress" when it does not; the
 * engine then rolls it out and makes it the environment's current deployment.
 */
export function startDeployment(
  envId: string,
  opts: StartDeploymentOptions = {}
): EngineResult<CicdDeployment> {
  const env = environmentStore.get().find((e) => e.id === envId)
  if (!env)
    return blocked({ kind: "not-found", what: "environment", id: envId })
  const list = artifactStore.get()
  const artifact =
    list.find((a) => a.id === opts.artifactId) ??
    (opts.version
      ? list.find(
          (a) =>
            a.version === opts.version &&
            (!opts.repoId || a.repoId === opts.repoId) &&
            a.type === "Container image"
        )
      : undefined)
  if (!artifact)
    return blocked({
      kind: "not-found",
      what: "artifact",
      id: opts.artifactId ?? opts.version ?? "",
    })
  const build = runStore.get().find((r) => r.id === artifact.runId)
  const now = engineNow()
  const reason = checkDeployment({
    env,
    artifact,
    branch: build?.branch,
    changeNumber: opts.changeNumber,
    gates: gateStore.get(),
    freezeWindows: freezeWindowStore.get(),
    at: now,
  })
  if (reason) return blocked(reason)

  const actorId = opts.actorId ?? currentUser.id
  const deployments = deploymentStore.get()
  const required = env.protection.requiredApprovals
  const base = {
    envId,
    repoId: artifact.repoId,
    artifactId: artifact.id,
    startedAt: now.toISOString(),
  }
  const dep: CicdDeployment = {
    ...base,
    id: nextNumericId(
      "dep-",
      deployments.map((d) => d.id),
      4
    ),
    version: artifact.version,
    sha: artifact.sha,
    status: required > 0 ? "Waiting approval" : "In progress",
    strategy: opts.strategy ?? strategyFor(env, artifact.repoId),
    deployedById: actorId,
    approvals: [],
    requiredApprovals: required,
    durationSec: 0,
    progressPct: 0,
    commitsIncluded: commitsIncludedFor(base, deployments, list),
    changeNumber: opts.changeNumber,
    note: opts.note,
  }
  deploymentStore.add(dep, "start")
  logCicd({
    action: "cicd.deployment.started",
    target: deploymentTarget(dep, env),
    summary:
      required > 0
        ? `Requested deployment of ${artifact.name.split("/").pop()} ${dep.version} to ${env.name}; waiting for ${required} approval${required === 1 ? "" : "s"}`
        : `Started deployment of ${artifact.name.split("/").pop()} ${dep.version} to ${env.name}`,
    after: dep.version,
    actorId,
  })
  startEngine()
  return ok(dep)
}

/**
 * Approve a deployment that is waiting. A deployment owned by a run is
 * approved through its gate (same as `approveGate`); a standalone one starts
 * rolling out once it has the required approvals.
 */
export function approveDeployment(
  deploymentId: string,
  decision: { userId?: string; comment?: string } = {}
): EngineResult<CicdDeployment> {
  const dep = deploymentStore.get().find((d) => d.id === deploymentId)
  if (!dep)
    return blocked({ kind: "not-found", what: "deployment", id: deploymentId })
  if (dep.status !== "Waiting approval")
    return blocked({ kind: "not-waiting", status: dep.status })
  const userId = decision.userId ?? currentUser.id
  if (dep.runId && dep.gateJobId) {
    const result = approveGate(dep.runId, dep.gateJobId, decision)
    if (!result.ok) return result
    return ok(deploymentStore.get().find((d) => d.id === deploymentId) ?? dep)
  }
  const env = environmentStore.get().find((e) => e.id === dep.envId)
  if (!env)
    return blocked({ kind: "not-found", what: "environment", id: dep.envId })
  if (env.protection.preventSelfApproval && userId === dep.deployedById)
    return blocked({ kind: "self-approval", userId })
  if (dep.approvals.some((a) => a.userId === userId))
    return blocked({ kind: "already-decided", userId })
  if (env.lock)
    return blocked({ kind: "locked", envId: env.id, lock: env.lock })
  const approvals = [
    ...dep.approvals,
    {
      userId,
      status: "Approved" as const,
      at: engineNow().toISOString(),
      comment: decision.comment,
    },
  ]
  const opened =
    approvals.filter((a) => a.status === "Approved").length >=
    dep.requiredApprovals
  const next: CicdDeployment = {
    ...dep,
    approvals,
    status: opened ? "In progress" : "Waiting approval",
  }
  deploymentStore.patch(dep.id, next)
  logCicd({
    action: "cicd.deployment.approved",
    target: deploymentTarget(next, env),
    summary: `Approved deployment of ${dep.version} to ${env.name}${opened ? "" : " (more approvals needed)"}`,
    reason: decision.comment,
    actorId: userId,
  })
  startEngine()
  return ok(next)
}

/** Reject a waiting deployment: it is Canceled (and its run fails at the gate). */
export function rejectDeployment(
  deploymentId: string,
  decision: { userId?: string; comment?: string } = {}
): EngineResult<CicdDeployment> {
  const dep = deploymentStore.get().find((d) => d.id === deploymentId)
  if (!dep)
    return blocked({ kind: "not-found", what: "deployment", id: deploymentId })
  if (dep.status !== "Waiting approval")
    return blocked({ kind: "not-waiting", status: dep.status })
  const userId = decision.userId ?? currentUser.id
  if (dep.runId && dep.gateJobId) {
    const result = rejectGate(dep.runId, dep.gateJobId, decision)
    if (!result.ok) return result
    return ok(deploymentStore.get().find((d) => d.id === deploymentId) ?? dep)
  }
  const env = environmentStore.get().find((e) => e.id === dep.envId)
  const now = engineNow().toISOString()
  const next: CicdDeployment = {
    ...dep,
    status: "Canceled",
    finishedAt: now,
    approvals: [
      ...dep.approvals,
      { userId, status: "Rejected", at: now, comment: decision.comment },
    ],
  }
  deploymentStore.patch(dep.id, next)
  if (env)
    logCicd({
      action: "cicd.deployment.rejected",
      target: deploymentTarget(next, env),
      summary: `Rejected deployment of ${dep.version} to ${env.name}`,
      reason: decision.comment,
      actorId: userId,
    })
  return ok(next)
}

/**
 * Roll an environment back to an earlier deployment. `deploymentId` is the
 * deployment to return to (a previous Succeeded one in that environment).
 * The deployment that is current for the same repository is marked "Rolled
 * back" and a new deployment (`rollbackOf` pointing at it) redeploys the
 * earlier artifact. A rollback is an emergency path: it skips approvals,
 * freeze windows and gates, but never a lock.
 */
export function rollbackEnvironment(
  envId: string,
  deploymentId: string,
  opts: { actorId?: string; reason?: string; changeNumber?: string } = {}
): EngineResult<CicdDeployment> {
  const env = environmentStore.get().find((e) => e.id === envId)
  if (!env)
    return blocked({ kind: "not-found", what: "environment", id: envId })
  const deployments = deploymentStore.get()
  const target = deployments.find(
    (d) => d.id === deploymentId && d.envId === envId
  )
  if (!target)
    return blocked({ kind: "not-found", what: "deployment", id: deploymentId })
  if (env.lock) return blocked({ kind: "locked", envId, lock: env.lock })
  const current = deployments
    .filter(
      (d) =>
        d.envId === envId &&
        d.repoId === target.repoId &&
        d.status === "Succeeded"
    )
    .sort((a, b) =>
      (b.finishedAt ?? b.startedAt).localeCompare(a.finishedAt ?? a.startedAt)
    )[0]
  if (!current || current.id === target.id)
    return blocked({ kind: "nothing-to-roll-back", envId })
  const actorId = opts.actorId ?? currentUser.id
  const now = engineNow().toISOString()
  const dep: CicdDeployment = {
    id: nextNumericId(
      "dep-",
      deployments.map((d) => d.id),
      4
    ),
    envId,
    repoId: target.repoId,
    pipelineId: target.pipelineId,
    artifactId: target.artifactId,
    version: target.version,
    sha: target.sha,
    status: "In progress",
    strategy: target.strategy,
    deployedById: actorId,
    approvals: [],
    requiredApprovals: 0,
    startedAt: now,
    durationSec: 0,
    progressPct: 0,
    commitsIncluded: 1,
    rollbackOf: current.id,
    changeNumber: opts.changeNumber,
    note: opts.reason ?? `Rollback of ${current.version} to ${target.version}.`,
  }
  deploymentStore.set((list) => [
    dep,
    ...list.map((d) =>
      d.id === current.id
        ? {
            ...d,
            status: "Rolled back" as const,
            note: opts.reason ?? d.note,
          }
        : d
    ),
  ])
  environmentStore.patch(envId, {
    currentDeploymentId: currentDeploymentFor(envId, deploymentStore.get())?.id,
  })
  logCicd({
    action: "cicd.environment.rolled_back",
    target: envTarget(env),
    summary: `Rolled ${env.name} back from ${current.version} to ${target.version}`,
    before: current.version,
    after: target.version,
    reason: opts.reason,
    actorId,
  })
  startEngine()
  return ok(dep)
}

/** Lock an environment: nothing deploys into it until it is unlocked. */
export function lockEnvironment(
  envId: string,
  opts: { userId?: string; reason: string }
): EngineResult<CicdEnvironment> {
  const env = environmentStore.get().find((e) => e.id === envId)
  if (!env)
    return blocked({ kind: "not-found", what: "environment", id: envId })
  if (env.lock)
    return blocked({ kind: "already-locked", envId, lock: env.lock })
  const userId = opts.userId ?? currentUser.id
  const lock: EnvironmentLock = {
    lockedById: userId,
    reason: opts.reason,
    since: engineNow().toISOString(),
  }
  environmentStore.patch(envId, { lock })
  logCicd({
    action: "cicd.environment.locked",
    target: envTarget(env),
    summary: `Locked ${env.name}`,
    after: "Locked",
    reason: opts.reason,
    actorId: userId,
  })
  return ok({ ...env, lock })
}

/** Unlock an environment; deploy jobs held in the queue start on the next tick. */
export function unlockEnvironment(
  envId: string,
  opts: { userId?: string } = {}
): EngineResult<CicdEnvironment> {
  const env = environmentStore.get().find((e) => e.id === envId)
  if (!env)
    return blocked({ kind: "not-found", what: "environment", id: envId })
  if (!env.lock) return blocked({ kind: "not-locked", envId })
  environmentStore.patch(envId, { lock: undefined })
  logCicd({
    action: "cicd.environment.unlocked",
    target: envTarget(env),
    summary: `Unlocked ${env.name}`,
    before: `Locked by ${userName(env.lock.lockedById)}`,
    after: "Unlocked",
    reason: env.lock.reason,
    actorId: opts.userId,
  })
  startEngine()
  return ok({ ...env, lock: undefined })
}

/* -------------------------------------------------------------------------- */
/* Pure run transitions, re-exported for tests and advanced callers            */
/* -------------------------------------------------------------------------- */

export {
  advanceRun,
  approveGateTransition,
  cancelRunTransition,
  instantiateRun,
  rejectGateTransition,
  rerunSpec,
  settleRun,
} from "@/lib/data/cicd"
