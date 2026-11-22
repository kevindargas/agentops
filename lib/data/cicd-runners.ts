/**
 * Runner fleet: pools with their 24-hour load series and the individual
 * runners. A runner is Busy exactly when a seeded Running job holds it, so
 * the fleet view and the run pages agree. The hourly series and the weekly
 * heatmap are seeded telemetry (the fleet also serves workloads outside this
 * workspace); their last point is pinned to the real busy share.
 */

import {
  cicdHash,
  poolIdForLabel,
  runnerIdFor,
  runnerPoolSeeds,
  runnerSeedCounts,
} from "./cicd-core"
import { pipelineRuns } from "./cicd-runs"
import { runJobs } from "./cicd-sim"
import type {
  PipelineRun,
  Runner,
  RunnerHeatCell,
  RunnerPool,
  RunnerPoolPoint,
  RunnerStatus,
} from "./cicd-types"
import { createRng, hoursAgo, int, NOW } from "./seed"

const HOUR = 3_600_000

export const RUNNER_VERSION = "2.329.0"

const special: Record<string, { status: RunnerStatus; note: string }> = {
  "rnr-hosted-linux-08": {
    status: "Offline",
    note: "Heartbeat lost 47 minutes ago; the VM was reclaimed by the provider.",
  },
  "rnr-k8s-build-06": {
    status: "Provisioning",
    note: "Scaling up: queue depth crossed the pool threshold.",
  },
  "rnr-k8s-build-05": {
    status: "Draining",
    note: "Node is being replaced; the runner takes no new jobs.",
  },
  "rnr-gpu-eval-03": {
    status: "Offline",
    note: "Taken out for the NVIDIA driver upgrade.",
  },
}

function buildRunners(): Runner[] {
  const rng = createRng(8861)
  const busy = new Map<string, { runId: string; jobId: string }>()
  for (const run of pipelineRuns)
    for (const job of runJobs(run))
      if (job.status === "Running" && job.runnerId)
        busy.set(job.runnerId, { runId: run.id, jobId: job.id })

  const out: Runner[] = []
  for (const pool of runnerPoolSeeds) {
    const count = runnerSeedCounts[pool.id] ?? 0
    for (let i = 0; i < count; i++) {
      const id = runnerIdFor(pool.id, i)
      const current = busy.get(id)
      const odd = special[id]
      const status: RunnerStatus = current ? "Busy" : (odd?.status ?? "Idle")
      const offline = status === "Offline"
      const provisioning = status === "Provisioning"
      const jobs24h = provisioning ? 0 : int(rng, 14, 62) - (offline ? 10 : 0)
      out.push({
        id,
        poolId: pool.id,
        name: id.replace(/^rnr-/, ""),
        status,
        currentRunId: current?.runId,
        currentJobId: current?.jobId,
        version:
          id === "rnr-gpu-eval-03" || id === "rnr-deploy-03"
            ? "2.328.0"
            : RUNNER_VERSION,
        ip: `10.42.${16 + (cicdHash(pool.id) % 8)}.${11 + i * 7}`,
        lastSeen: offline
          ? hoursAgo(id === "rnr-gpu-eval-03" ? 5.4 : 0.78)
          : hoursAgo(rng() * 0.012),
        startedAt: provisioning
          ? hoursAgo(0.02)
          : hoursAgo(
              pool.kind === "Kubernetes autoscaled"
                ? 0.4 + rng() * 9
                : 20 + rng() * 300
            ),
        jobs24h: Math.max(0, jobs24h),
        utilization24hPct: provisioning
          ? 0
          : Math.round(22 + rng() * 51 - (offline ? 12 : 0)),
        note: current ? undefined : odd?.note,
      })
    }
  }
  return out
}

/** Every runner across the pools. */
export const runners: Runner[] = buildRunners()

export function getRunner(id?: string) {
  return runners.find((r) => r.id === id)
}

export function runnersForPool(poolId: string, list: Runner[] = runners) {
  return list.filter((r) => r.poolId === poolId)
}

/** Counts by status plus the share of online runners that are busy. */
export function runnerSummary(list: Runner[] = runners) {
  const count = (s: RunnerStatus) => list.filter((r) => r.status === s).length
  const busy = count("Busy")
  const idle = count("Idle")
  const draining = count("Draining")
  const online = busy + idle + draining
  return {
    total: list.length,
    busy,
    idle,
    draining,
    offline: count("Offline"),
    provisioning: count("Provisioning"),
    online,
    utilizationPct: online ? Math.round((busy / online) * 100) : 0,
  }
}

/** An Idle runner of the pool that serves `label`, if any. */
export function idleRunnerFor(label: string, list: Runner[] = runners) {
  const poolId = poolIdForLabel(label)
  return list.find((r) => r.poolId === poolId && r.status === "Idle")
}

/** Jobs waiting for a runner, by pool id. Counts queued runs' first jobs too. */
export function queuedJobsByPool(runs: PipelineRun[] = pipelineRuns) {
  const out: Record<string, number> = {}
  for (const run of runs) {
    if (run.status === "Queued") {
      for (const job of runJobs(run))
        if (job.status === "Pending" && !job.needs.length && !job.manual) {
          const poolId = poolIdForLabel(job.runnerLabel)
          out[poolId] = (out[poolId] ?? 0) + 1
        }
      continue
    }
    if (run.status !== "Running") continue
    for (const job of runJobs(run))
      if (job.status === "Queued") {
        const poolId = poolIdForLabel(job.runnerLabel)
        out[poolId] = (out[poolId] ?? 0) + 1
      }
  }
  return out
}

/* -------------------------------------------------------------------------- */
/* Pool series                                                                 */
/* -------------------------------------------------------------------------- */

/** Share of capacity in use by hour of day (UTC), 0 to 1. */
const diurnal = [
  0.12, 0.1, 0.16, 0.12, 0.1, 0.14, 0.2, 0.34, 0.52, 0.68, 0.78, 0.82, 0.74,
  0.8, 0.86, 0.83, 0.76, 0.64, 0.5, 0.4, 0.3, 0.24, 0.18, 0.14,
]

const poolLoad: Record<string, number> = {
  "pool-hosted-linux": 0.92,
  "pool-hosted-arm": 0.62,
  "pool-k8s-build": 1.08,
  "pool-gpu-eval": 0.84,
  "pool-deploy": 0.36,
}

function seriesFor(poolId: string): RunnerPoolPoint[] {
  const rng = createRng(cicdHash(`series:${poolId}`))
  const pool = runnerPoolSeeds.find((p) => p.id === poolId)!
  const members = runnersForPool(poolId)
  const summary = runnerSummary(members)
  const hourNow = Math.floor(NOW.getTime() / HOUR) * HOUR
  const out: RunnerPoolPoint[] = []
  for (let i = 23; i >= 0; i--) {
    const at = hourNow - i * HOUR
    const hour = new Date(at).getUTCHours()
    // The eval pool also peaks at 02:00 when the nightly suite runs.
    const nightly = poolId === "pool-gpu-eval" && hour === 2 ? 0.7 : 0
    const load = Math.min(
      1.25,
      (diurnal[hour] + nightly) * poolLoad[poolId] * (0.86 + rng() * 0.28)
    )
    const utilizationPct =
      i === 0 ? summary.utilizationPct : Math.min(100, Math.round(load * 100))
    const overflow = Math.max(0, load - 0.82)
    const queueDepth =
      i === 0 ? 0 : Math.round(overflow * 22 + (rng() < 0.2 ? 1 : 0))
    const online = pool.autoscale
      ? Math.max(
          pool.autoscale.min,
          Math.min(
            pool.autoscale.max,
            Math.round(pool.autoscale.max * Math.min(1, load) * 0.72)
          )
        )
      : summary.online
    out.push({
      at: new Date(at).toISOString(),
      label: `${String(hour).padStart(2, "0")}:00`,
      utilizationPct,
      queueDepth,
      waitSec: Math.round(4 + queueDepth * 21 + rng() * 9),
      online: i === 0 ? summary.online : online,
    })
  }
  return out
}

/** Runner pools with their hourly series for the last 24 hours. */
export const runnerPools: RunnerPool[] = runnerPoolSeeds.map((p) => ({
  ...p,
  series24h: seriesFor(p.id),
}))

export function getRunnerPool(id?: string) {
  return runnerPools.find((p) => p.id === id)
}

/** Peak and mean figures of a pool's 24-hour series. */
export function poolSeriesSummary(pool: RunnerPool) {
  const s = pool.series24h
  const mean = (xs: number[]) =>
    xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0
  return {
    avgUtilizationPct: Math.round(mean(s.map((p) => p.utilizationPct))),
    peakUtilizationPct: Math.max(...s.map((p) => p.utilizationPct)),
    peakQueueDepth: Math.max(...s.map((p) => p.queueDepth)),
    avgWaitSec: Math.round(mean(s.map((p) => p.waitSec))),
    p95WaitSec: [...s.map((p) => p.waitSec)].sort((a, b) => a - b)[
      Math.floor(s.length * 0.95) - 1
    ],
  }
}

/** Estimated runner spend of a pool over the last 24 hours, in USD. */
export function poolCost24h(pool: RunnerPool) {
  const busyMinutes = pool.series24h.reduce(
    (sum, p) => sum + (p.utilizationPct / 100) * p.online * 60,
    0
  )
  return Math.round(busyMinutes * pool.costPerMinute * 100) / 100
}

/**
 * Fleet utilization by weekday and hour (UTC), Monday first: 168 cells.
 * Pass a pool id for one pool's pattern.
 */
export function runnerHeatmap(poolId?: string): RunnerHeatCell[] {
  const rng = createRng(cicdHash(`heat:${poolId ?? "fleet"}`))
  const factor = poolId ? (poolLoad[poolId] ?? 0.8) : 0.82
  const out: RunnerHeatCell[] = []
  for (let day = 0; day < 7; day++)
    for (let hour = 0; hour < 24; hour++) {
      const weekend = day >= 5 ? 0.3 : 1
      const nightly =
        (!poolId || poolId === "pool-gpu-eval") && hour === 2 ? 0.34 : 0
      const load =
        (diurnal[hour] * weekend + nightly) * factor * (0.88 + rng() * 0.24)
      out.push({
        day,
        hour,
        utilizationPct: Math.max(2, Math.min(100, Math.round(load * 100))),
      })
    }
  return out
}

export const runnerWeekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
