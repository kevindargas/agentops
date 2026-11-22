import {
  RUNNER_VERSION,
  getRunJob,
  runJobs,
  type PipelineRun,
  type RunJob,
  type Runner,
  type RunnerPool,
  type RunnerPoolPoint,
} from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"
import { createStore } from "@/lib/store"

import { cancelRun, engineNow, logCicd } from "../engine"
import { pipelineStore, runnerPoolStore, runnerStore } from "../store"

/**
 * Fleet management for the Runners page: the selectors the page needs on top
 * of `lib/data/cicd-runners`, the autoscaling estimator, and the operator
 * actions (drain, pause, resume, restart, update, remove, register).
 *
 * The engine owns Busy/Idle transitions. The actions here only move a runner
 * between states the engine never schedules onto (Draining, Offline,
 * Provisioning) or back to Idle, so the two never fight over a runner.
 */

/* -------------------------------------------------------------------------- */
/* Local state                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Paused runners are Offline in the shared store (so the engine skips them)
 * and listed here so the page can label them "Paused" instead of "Offline".
 */
export const fleetMetaStore = createStore<{ paused: string[] }>({ paused: [] })

/** Runners the operator asked to drain; they go Offline once their job ends. */
const drainRequested = new Set<string>()
let watching = false

function settleDrains() {
  for (const r of runnerStore.get()) {
    if (!drainRequested.has(r.id)) continue
    if (r.status !== "Draining") {
      drainRequested.delete(r.id)
      continue
    }
    if (r.currentRunId) continue
    drainRequested.delete(r.id)
    runnerStore.patch(r.id, {
      status: "Offline",
      lastSeen: engineNow().toISOString(),
      note: `Drained by ${currentUser.name}; the last job finished and the runner went offline.`,
    })
    logCicd({
      action: "cicd.runner.drained",
      target: runnerTarget(r),
      summary: `${r.name} finished its job and went offline`,
      before: "Draining",
      after: "Offline",
    })
  }
}

function watchDrains() {
  if (watching) return
  watching = true
  runnerStore.subscribe(() => {
    if (drainRequested.size) queueMicrotask(settleDrains)
  })
}

const runnerTarget = (r: Pick<Runner, "id" | "name">) => ({
  kind: "runner",
  id: r.id,
  label: r.name,
  href: `/cicd/runners?runner=${r.id}`,
})

const poolTarget = (p: Pick<RunnerPool, "id" | "name">) => ({
  kind: "runner-pool",
  id: p.id,
  label: p.name,
  href: `/cicd/runners?pool=${p.id}`,
})

/* -------------------------------------------------------------------------- */
/* Display helpers                                                             */
/* -------------------------------------------------------------------------- */

export type RunnerDisplayStatus = Runner["status"] | "Paused"

export function displayStatus(
  runner: Pick<Runner, "id" | "status">,
  paused: string[]
): RunnerDisplayStatus {
  return runner.status === "Offline" && paused.includes(runner.id)
    ? "Paused"
    : runner.status
}

export const runnerStatusOrder: RunnerDisplayStatus[] = [
  "Busy",
  "Draining",
  "Idle",
  "Provisioning",
  "Paused",
  "Offline",
]

const versionParts = (v: string) => v.split(".").map((n) => Number(n) || 0)

/** True when the runner agent is behind the fleet's current version. */
export function isOutdated(version: string) {
  const a = versionParts(version)
  const b = versionParts(RUNNER_VERSION)
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) < (b[i] ?? 0)) return true
    if ((a[i] ?? 0) > (b[i] ?? 0)) return false
  }
  return false
}

export interface RunnerJobRef {
  run: PipelineRun
  job: RunJob
  pipelineName: string
}

/** The job a runner is working on right now, resolved against live runs. */
export function currentJobOf(
  runner: Pick<Runner, "currentRunId" | "currentJobId">,
  runs: PipelineRun[]
): RunnerJobRef | undefined {
  if (!runner.currentRunId || !runner.currentJobId) return undefined
  const run = runs.find((r) => r.id === runner.currentRunId)
  const job = run && getRunJob(run, runner.currentJobId)
  if (!run || !job) return undefined
  return { run, job, pipelineName: pipelineName(run.pipelineId) }
}

function pipelineName(id: string) {
  return pipelineStore.get().find((p) => p.id === id)?.name ?? id
}

/** Jobs a runner has executed, newest first. */
export function recentJobsFor(
  runnerId: string,
  runs: PipelineRun[],
  limit = 8
): RunnerJobRef[] {
  const out: RunnerJobRef[] = []
  for (const run of runs) {
    for (const job of runJobs(run)) {
      if (job.runnerId !== runnerId || job.status === "Pending") continue
      out.push({ run, job, pipelineName: pipelineName(run.pipelineId) })
    }
    if (out.length >= limit) break
  }
  return out.slice(0, limit)
}

/* -------------------------------------------------------------------------- */
/* Fleet series                                                                */
/* -------------------------------------------------------------------------- */

export interface FleetHour {
  at: string
  label: string
  queueDepth: number
  /** Queue-weighted mean wait across pools, seconds. */
  waitSec: number
  /** Slowest pool that hour, seconds. */
  worstWaitSec: number
  worstPool: string
  utilizationPct: number
}

/** Hour-by-hour fleet totals over the pools' 24-hour series. */
export function fleetSeries(pools: RunnerPool[]): FleetHour[] {
  const hours = pools[0]?.series24h.length ?? 0
  return Array.from({ length: hours }, (_, i) => {
    const points = pools.map((p) => ({ pool: p, pt: p.series24h[i] }))
    const online = points.reduce((s, x) => s + x.pt.online, 0)
    const busy = points.reduce(
      (s, x) => s + (x.pt.utilizationPct / 100) * x.pt.online,
      0
    )
    const worst = points.reduce((a, b) => (b.pt.waitSec > a.pt.waitSec ? b : a))
    return {
      at: points[0].pt.at,
      label: points[0].pt.label,
      queueDepth: points.reduce((s, x) => s + x.pt.queueDepth, 0),
      waitSec: Math.round(
        points.reduce((s, x) => s + x.pt.waitSec * x.pt.online, 0) /
          Math.max(1, online)
      ),
      worstWaitSec: worst.pt.waitSec,
      worstPool: worst.pool.name,
      utilizationPct: online ? Math.round((busy / online) * 100) : 0,
    }
  })
}

const percentile = (values: number[], p: number) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}

/** Median and p95 queue wait over every pool-hour of the last 24 hours. */
export function fleetWait(pools: RunnerPool[]) {
  const waits = pools.flatMap((p) => p.series24h.map((pt) => pt.waitSec))
  return { medianSec: percentile(waits, 0.5), p95Sec: percentile(waits, 0.95) }
}

/* -------------------------------------------------------------------------- */
/* Autoscaling estimate                                                        */
/* -------------------------------------------------------------------------- */

export interface ScalingConfig {
  min: number
  max: number
  scaleUpQueueDepth: number
  idleTimeoutMin: number
}

export interface ScalingHour {
  label: string
  /** Runners the hour's workload needs: busy plus queued. */
  demand: number
  /** Runners the autoscaler keeps online under the config. */
  capacity: number
  /** Jobs left waiting because capacity is below demand. */
  queue: number
  waitSec: number
}

export interface ScalingEstimate {
  hours: ScalingHour[]
  avgWaitSec: number
  p95WaitSec: number
  peakQueue: number
  peakRunners: number
  /** Hours where demand exceeded the ceiling. */
  saturatedHours: number
  runnerHours: number
  dailyCost: number
}

const demandOf = (pt: RunnerPoolPoint) =>
  (pt.utilizationPct / 100) * pt.online + pt.queueDepth

/**
 * Replay a pool's last 24 hours under a scaling config. Demand is what the
 * pool actually had to run each hour (busy runners plus queued jobs). The
 * autoscaler holds `min` warm, adds runners once the queue reaches the
 * scale-up threshold, never exceeds `max`, and keeps a runner for the idle
 * timeout after it is no longer needed. Wait time follows the seeded
 * telemetry: a few seconds of dispatch plus about 21 seconds per queued job,
 * with a cold-start penalty in hours that scale up.
 */
export function estimateScaling(
  pool: RunnerPool,
  config: ScalingConfig
): ScalingEstimate {
  const min = Math.max(0, Math.min(config.min, config.max))
  const max = Math.max(1, config.max)
  const tolerated = Math.max(0, config.scaleUpQueueDepth - 1)
  let previous = min
  let runnerMinutes = 0
  const hours: ScalingHour[] = pool.series24h.map((pt) => {
    const demand = demandOf(pt)
    const wanted = Math.ceil(Math.max(0, demand - tolerated * 0.5))
    const capacity = Math.max(min, Math.min(max, wanted))
    const queue = Math.max(0, demand - capacity)
    const coldStart = capacity > previous ? 9 * (capacity - previous) : 0
    const waitSec = Math.round(4 + queue * 21 + Math.min(45, coldStart))
    const lingering = Math.max(0, previous - capacity)
    runnerMinutes +=
      capacity * 60 + lingering * Math.min(60, config.idleTimeoutMin)
    previous = capacity
    return {
      label: pt.label,
      demand: Math.round(demand * 10) / 10,
      capacity,
      queue: Math.round(queue * 10) / 10,
      waitSec,
    }
  })
  const waits = hours.map((h) => h.waitSec)
  return {
    hours,
    avgWaitSec: Math.round(waits.reduce((a, b) => a + b, 0) / waits.length),
    p95WaitSec: percentile(waits, 0.95),
    peakQueue: Math.max(...hours.map((h) => h.queue)),
    peakRunners: Math.max(...hours.map((h) => h.capacity)),
    saturatedHours: hours.filter((h) => h.demand > max).length,
    runnerHours: Math.round(runnerMinutes / 6) / 10,
    dailyCost: Math.round(runnerMinutes * pool.costPerMinute * 100) / 100,
  }
}

/** Scaling config a pool runs under today; fixed pools pin min = max. */
export function scalingConfigOf(pool: RunnerPool, members: Runner[]) {
  if (pool.autoscale) return pool.autoscale
  const size = Math.max(1, members.length)
  return { min: size, max: size, scaleUpQueueDepth: 1, idleTimeoutMin: 0 }
}

/* -------------------------------------------------------------------------- */
/* Actions                                                                     */
/* -------------------------------------------------------------------------- */

export interface FleetActionResult {
  ok: boolean
  title: string
  description?: string
}

const find = (id: string) => runnerStore.get().find((r) => r.id === id)
const missing = (id: string): FleetActionResult => ({
  ok: false,
  title: "Runner not found",
  description: `${id} is no longer registered.`,
})

const setPaused = (id: string, paused: boolean) =>
  fleetMetaStore.set((s) => ({
    paused: paused
      ? [...new Set([...s.paused, id])]
      : s.paused.filter((x) => x !== id),
  }))

/** Seconds of real time a provisioning runner takes to come online. */
export const PROVISION_MS = 5000

function bringOnlineLater(id: string) {
  window.setTimeout(() => {
    const r = find(id)
    if (r?.status !== "Provisioning") return
    runnerStore.patch(id, {
      status: "Idle",
      lastSeen: engineNow().toISOString(),
      startedAt: engineNow().toISOString(),
      note: undefined,
    })
  }, PROVISION_MS)
}

/** Stop scheduling onto a runner; it goes Offline once its job finishes. */
export function drainRunner(id: string): FleetActionResult {
  const r = find(id)
  if (!r) return missing(id)
  if (r.status === "Busy") {
    drainRequested.add(id)
    watchDrains()
    runnerStore.patch(id, {
      status: "Draining",
      note: `Draining for ${currentUser.name}: finishing the current job, then going offline.`,
    })
    logCicd({
      action: "cicd.runner.drain-requested",
      target: runnerTarget(r),
      summary: `Started draining ${r.name}`,
      before: "Busy",
      after: "Draining",
    })
    return {
      ok: true,
      title: `Draining ${r.name}`,
      description:
        "It takes no new jobs and goes offline when the current job finishes.",
    }
  }
  if (r.status === "Idle") {
    runnerStore.patch(id, {
      status: "Offline",
      lastSeen: engineNow().toISOString(),
      note: `Drained by ${currentUser.name}; it was idle, so it went offline immediately.`,
    })
    logCicd({
      action: "cicd.runner.drained",
      target: runnerTarget(r),
      summary: `Drained ${r.name}`,
      before: "Idle",
      after: "Offline",
    })
    return {
      ok: true,
      title: `${r.name} is offline`,
      description: "It was idle, so there was no job to wait for.",
    }
  }
  return {
    ok: false,
    title: `${r.name} cannot be drained`,
    description: `It is ${r.status.toLowerCase()}.`,
  }
}

/** Hold an idle runner out of scheduling without shutting it down. */
export function pauseRunner(id: string): FleetActionResult {
  const r = find(id)
  if (!r) return missing(id)
  if (r.status !== "Idle")
    return {
      ok: false,
      title: `${r.name} cannot be paused`,
      description:
        r.status === "Busy"
          ? "It is running a job. Drain it to stop it after that job."
          : `It is ${r.status.toLowerCase()}.`,
    }
  setPaused(id, true)
  runnerStore.patch(id, {
    status: "Offline",
    note: `Paused by ${currentUser.name}. The machine stays up but takes no jobs.`,
  })
  logCicd({
    action: "cicd.runner.paused",
    target: runnerTarget(r),
    summary: `Paused ${r.name}`,
    before: "Idle",
    after: "Paused",
  })
  return {
    ok: true,
    title: `${r.name} paused`,
    description: "It takes no jobs until you resume it.",
  }
}

/** Resume a paused or draining runner, or restart an offline one. */
export function resumeRunner(id: string): FleetActionResult {
  const r = find(id)
  if (!r) return missing(id)
  const paused = fleetMetaStore.get().paused.includes(id)
  if (r.status === "Draining") {
    drainRequested.delete(id)
    const next = r.currentRunId ? "Busy" : "Idle"
    runnerStore.patch(id, { status: next, note: undefined })
    logCicd({
      action: "cicd.runner.resumed",
      target: runnerTarget(r),
      summary: `Canceled the drain of ${r.name}`,
      before: "Draining",
      after: next,
    })
    return {
      ok: true,
      title: `${r.name} is back in rotation`,
      description:
        next === "Busy"
          ? "It keeps its current job and takes new ones afterwards."
          : "It is idle and can take jobs.",
    }
  }
  if (r.status === "Offline" && paused) {
    setPaused(id, false)
    runnerStore.patch(id, {
      status: "Idle",
      lastSeen: engineNow().toISOString(),
      note: undefined,
    })
    logCicd({
      action: "cicd.runner.resumed",
      target: runnerTarget(r),
      summary: `Resumed ${r.name}`,
      before: "Paused",
      after: "Idle",
    })
    return {
      ok: true,
      title: `${r.name} resumed`,
      description: "It is idle and can take jobs.",
    }
  }
  if (r.status === "Offline") {
    runnerStore.patch(id, {
      status: "Provisioning",
      note: `Restart requested by ${currentUser.name}; waiting for the agent to register.`,
    })
    bringOnlineLater(id)
    logCicd({
      action: "cicd.runner.restarted",
      target: runnerTarget(r),
      summary: `Restarted ${r.name}`,
      before: "Offline",
      after: "Provisioning",
    })
    return {
      ok: true,
      title: `Restarting ${r.name}`,
      description: "It is provisioning and comes online in a few seconds.",
    }
  }
  return {
    ok: false,
    title: `${r.name} is already ${r.status.toLowerCase()}`,
  }
}

/** Move an idle or offline runner to the fleet's current agent version. */
export function updateRunner(id: string): FleetActionResult {
  const r = find(id)
  if (!r) return missing(id)
  if (!isOutdated(r.version))
    return { ok: false, title: `${r.name} is already on ${RUNNER_VERSION}` }
  if (r.status === "Busy" || r.status === "Draining")
    return {
      ok: false,
      title: `${r.name} cannot be updated now`,
      description: "The agent is replaced between jobs. Drain it first.",
    }
  runnerStore.patch(id, { version: RUNNER_VERSION })
  logCicd({
    action: "cicd.runner.updated",
    target: runnerTarget(r),
    summary: `Updated the agent on ${r.name}`,
    before: r.version,
    after: RUNNER_VERSION,
  })
  return {
    ok: true,
    title: `${r.name} updated`,
    description: `Agent ${r.version} to ${RUNNER_VERSION}.`,
  }
}

/**
 * Deregister a runner. A runner with a job is refused unless `force` is set,
 * in which case its run is canceled through the engine first.
 */
export function removeRunner(id: string, force = false): FleetActionResult {
  const r = find(id)
  if (!r) return missing(id)
  let canceled: string | undefined
  if (r.currentRunId) {
    if (!force)
      return {
        ok: false,
        title: `${r.name} is running a job`,
        description: "Drain it first, or force the removal to cancel the run.",
      }
    const result = cancelRun(r.currentRunId)
    if (result.ok) canceled = result.value.id
  }
  drainRequested.delete(id)
  setPaused(id, false)
  runnerStore.remove(id)
  logCicd({
    action: "cicd.runner.removed",
    target: { ...runnerTarget(r), href: `/cicd/runners?pool=${r.poolId}` },
    summary: canceled
      ? `Force-removed ${r.name} and canceled ${canceled}`
      : `Removed ${r.name}`,
    before: r.status,
    after: "Removed",
  })
  return {
    ok: true,
    title: `${r.name} removed`,
    description: canceled
      ? `Its run ${canceled} was canceled.`
      : "The registration was deleted; the pool has one runner fewer.",
  }
}

/** Id the next runner registered into a pool will get. */
export function nextRunnerId(poolId: string, list: Runner[]) {
  const prefix = `rnr-${poolId.replace(/^pool-/, "")}-`
  const max = list
    .filter((r) => r.id.startsWith(prefix))
    .reduce((m, r) => Math.max(m, Number(r.id.slice(prefix.length)) || 0), 0)
  return `${prefix}${String(max + 1).padStart(2, "0")}`
}

/** Add a Provisioning runner to a pool; it comes online a few seconds later. */
export function registerRunner(poolId: string): FleetActionResult & {
  runnerId?: string
} {
  const pool = runnerPoolStore.get().find((p) => p.id === poolId)
  if (!pool) return { ok: false, title: "Pool not found", description: poolId }
  const list = runnerStore.get()
  const id = nextRunnerId(poolId, list)
  const nowIso = engineNow().toISOString()
  const n = Number(id.slice(-2))
  runnerStore.add(
    {
      id,
      poolId,
      name: id.replace(/^rnr-/, ""),
      status: "Provisioning",
      version: RUNNER_VERSION,
      ip: `10.42.${24 + (poolId.length % 6)}.${40 + n * 3}`,
      lastSeen: nowIso,
      startedAt: nowIso,
      jobs24h: 0,
      utilization24hPct: 0,
      note: `Registered by ${currentUser.name}; waiting for the agent's first heartbeat.`,
    },
    "end"
  )
  bringOnlineLater(id)
  logCicd({
    action: "cicd.runner.registered",
    target: runnerTarget({ id, name: id.replace(/^rnr-/, "") }),
    summary: `Registered ${id.replace(/^rnr-/, "")} in ${pool.name}`,
    after: "Provisioning",
  })
  return {
    ok: true,
    runnerId: id,
    title: `${id.replace(/^rnr-/, "")} registered`,
    description: `Provisioning in ${pool.name}; it comes online in a few seconds.`,
  }
}

/** Save a pool's autoscaling settings (or turn autoscaling off). */
export function saveScaling(
  poolId: string,
  config: ScalingConfig | undefined
): FleetActionResult {
  const pool = runnerPoolStore.get().find((p) => p.id === poolId)
  if (!pool) return { ok: false, title: "Pool not found", description: poolId }
  const describe = (c?: ScalingConfig) =>
    c
      ? `${c.min} to ${c.max} runners, scale up at ${c.scaleUpQueueDepth} queued, idle ${c.idleTimeoutMin}m`
      : "Fixed capacity"
  runnerPoolStore.patch(poolId, (p) => ({ ...p, autoscale: config }))
  logCicd({
    action: "cicd.runner-pool.scaling-changed",
    target: poolTarget(pool),
    summary: `Changed autoscaling of ${pool.name}`,
    before: describe(pool.autoscale),
    after: describe(config),
  })
  return {
    ok: true,
    title: `${pool.name} scaling saved`,
    description: describe(config),
  }
}
