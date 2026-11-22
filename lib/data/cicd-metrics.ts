/**
 * Delivery metrics derived from runs and deployments: per-pipeline health,
 * daily run outcomes, duration and queue trends, failure categories, build
 * minutes and the four DORA keys. Every selector takes its list so client
 * stores can recompute after a run or deployment changes.
 */

import { pipelines, poolIdForLabel, runnerPoolSeeds } from "./cicd-core"
import {
  artifacts,
  CICD_HISTORY_DAYS,
  cicdDeployments,
  cicdEnvironments,
  deploymentTime,
  pipelineRuns,
} from "./cicd-runs"
import { isRunActive, runJobs } from "./cicd-sim"
import { cicdDayKey, cicdDayKeys, cicdDayLabel } from "./cicd-tests"
import type {
  Artifact,
  CicdDeployment,
  CicdEnvironment,
  DoraDay,
  DoraTier,
  FailureCategory,
  Pipeline,
  PipelineRun,
  PipelineRunStatus,
  RunJob,
} from "./cicd-types"
import type { WindowComparison } from "./metrics"
import { createRng, NOW } from "./seed"

const DAY = 86_400_000

const sinceIso = (days: number) =>
  new Date(NOW.getTime() - days * DAY).toISOString()

function percentile(values: number[], p: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  )
  return sorted[index]
}

const median = (values: number[]) => percentile(values, 50)

function compare(current: number, previous: number): WindowComparison {
  const delta = Math.round((current - previous) * 100) / 100
  return {
    current,
    previous,
    delta,
    deltaPct:
      previous === 0 ? null : Math.round((delta / previous) * 1000) / 10,
  }
}

/* -------------------------------------------------------------------------- */
/* Runs                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Seconds a run spent working: wall-clock duration minus time parked at
 * manual gates. Use this, not `durationSec`, for duration statistics.
 */
export function runActiveSec(run: PipelineRun) {
  const gateWait = runJobs(run)
    .filter((j) => j.manual)
    .reduce((s, j) => s + j.elapsedSec, 0)
  return Math.max(0, Math.round(run.durationSec - gateWait))
}

export const pipelineRunStatuses: PipelineRunStatus[] = [
  "Queued",
  "Running",
  "Waiting approval",
  "Succeeded",
  "Failed",
  "Canceled",
  "Skipped",
]

export const failureCategories: FailureCategory[] = [
  "Test failure",
  "Flaky test",
  "Build error",
  "Infrastructure",
  "Timeout",
  "Policy gate",
  "Eval gate",
]

/** Count of runs per status. */
export function runStatusCounts(runs: PipelineRun[] = pipelineRuns) {
  const out = Object.fromEntries(
    pipelineRunStatuses.map((s) => [s, 0])
  ) as Record<PipelineRunStatus, number>
  for (const r of runs) out[r.status]++
  return out
}

/** Runs that are queued, running or waiting on an approval. */
export function activeRuns(runs: PipelineRun[] = pipelineRuns) {
  return runs.filter(isRunActive)
}

/**
 * Runs and standalone deployments waiting on an approval; the sidebar badge
 * and the Overview "needs you" count.
 */
export function pendingCicdApprovalCount(
  runs: PipelineRun[] = pipelineRuns,
  deployments: CicdDeployment[] = cicdDeployments
) {
  return (
    runs.filter((r) => r.status === "Waiting approval").length +
    deployments.filter((d) => d.status === "Waiting approval" && !d.runId)
      .length
  )
}

/** The manual gate a run is parked at, when it is waiting on an approval. */
export function waitingGate(run: PipelineRun): RunJob | undefined {
  return runJobs(run).find((j) => j.manual && j.status === "Waiting approval")
}

/** Success rate in percent over finished runs (Succeeded or Failed). */
export function successRate(runs: PipelineRun[]) {
  const done = runs.filter(
    (r) => r.status === "Succeeded" || r.status === "Failed"
  )
  if (!done.length) return null
  return (
    Math.round(
      (done.filter((r) => r.status === "Succeeded").length / done.length) * 1000
    ) / 10
  )
}

export type PipelineHealth =
  "Healthy" | "Degraded" | "Failing" | "Paused" | "No runs"

export interface PipelineStats {
  runs7d: number
  runs30d: number
  /** Percent, null without a finished run in the window. */
  successRate7d: number | null
  successRate30d: number | null
  p50DurationSec: number
  p95DurationSec: number
  avgQueueSec: number
  lastRun?: PipelineRun
  lastSuccessAt?: string
  lastFailureAt?: string
  /** Statuses of the most recent 20 runs, oldest first. */
  trend: PipelineRunStatus[]
  /** Working seconds of the most recent 20 finished runs, oldest first. */
  durationTrend: number[]
  /** Runs in flight right now. */
  active: number
  /** Consecutive failures at the head of the history. */
  failureStreak: number
  health: PipelineHealth
}

/** Sort order for pipeline health: worst first. */
export const pipelineHealthRank: Record<PipelineStats["health"], number> = {
  Failing: 0,
  Degraded: 1,
  Paused: 2,
  "No runs": 3,
  Healthy: 4,
}

/** Health and throughput figures for one pipeline, derived from `runs`. */
export function pipelineStats(
  pipeline: Pick<Pipeline, "id" | "enabled">,
  runs: PipelineRun[] = pipelineRuns
): PipelineStats {
  const own = runs
    .filter((r) => r.pipelineId === pipeline.id)
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))
  const s7 = sinceIso(7)
  const s30 = sinceIso(30)
  const r7 = own.filter((r) => r.queuedAt >= s7)
  const r30 = own.filter((r) => r.queuedAt >= s30)
  const finished = r30.filter(
    (r) => r.status === "Succeeded" || r.status === "Failed"
  )
  const durations = finished
    .filter((r) => r.status === "Succeeded")
    .map(runActiveSec)
  const settled = own.filter(
    (r) => r.status === "Succeeded" || r.status === "Failed"
  )
  let failureStreak = 0
  for (const r of settled) {
    if (r.status !== "Failed") break
    failureStreak++
  }
  const rate7 = successRate(r7)
  const health: PipelineHealth = !pipeline.enabled
    ? "Paused"
    : !own.length
      ? "No runs"
      : failureStreak >= 3 || (rate7 !== null && rate7 < 60)
        ? "Failing"
        : failureStreak >= 1 || (rate7 !== null && rate7 < 85)
          ? "Degraded"
          : "Healthy"
  return {
    runs7d: r7.length,
    runs30d: r30.length,
    successRate7d: rate7,
    successRate30d: successRate(r30),
    p50DurationSec: Math.round(median(durations)),
    p95DurationSec: Math.round(percentile(durations, 95)),
    avgQueueSec: r30.length
      ? Math.round(r30.reduce((s, r) => s + r.queueSec, 0) / r30.length)
      : 0,
    lastRun: own[0],
    lastSuccessAt: own.find((r) => r.status === "Succeeded")?.finishedAt,
    lastFailureAt: own.find((r) => r.status === "Failed")?.finishedAt,
    trend: own
      .slice(0, 20)
      .map((r) => r.status)
      .reverse(),
    durationTrend: settled.slice(0, 20).map(runActiveSec).reverse(),
    active: own.filter(isRunActive).length,
    failureStreak,
    health,
  }
}

export interface RunOutcomeDay {
  date: string
  label: string
  succeeded: number
  failed: number
  canceled: number
  /** Queued, running, waiting or skipped. */
  other: number
  total: number
}

/** Runs per day by outcome, oldest first. */
export function runOutcomeDaily(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
): RunOutcomeDay[] {
  const rows = new Map<string, RunOutcomeDay>(
    cicdDayKeys(days).map((date) => [
      date,
      {
        date,
        label: cicdDayLabel(date),
        succeeded: 0,
        failed: 0,
        canceled: 0,
        other: 0,
        total: 0,
      },
    ])
  )
  for (const r of runs) {
    const row = rows.get(r.queuedAt.slice(0, 10))
    if (!row) continue
    row.total++
    if (r.status === "Succeeded") row.succeeded++
    else if (r.status === "Failed") row.failed++
    else if (r.status === "Canceled") row.canceled++
    else row.other++
  }
  return [...rows.values()]
}

/** Median and p95 working duration in minutes of finished runs per day. */
export function durationTrendDaily(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
) {
  const byDay = new Map<string, number[]>()
  for (const r of runs) {
    if (r.status !== "Succeeded" && r.status !== "Failed") continue
    const key = r.queuedAt.slice(0, 10)
    byDay.set(key, [...(byDay.get(key) ?? []), runActiveSec(r) / 60])
  }
  return cicdDayKeys(days).map((date) => {
    const values = byDay.get(date) ?? []
    return {
      date,
      label: cicdDayLabel(date),
      p50: Math.round(median(values) * 10) / 10,
      p95: Math.round(percentile(values, 95) * 10) / 10,
      runs: values.length,
    }
  })
}

/** Mean and p95 queue time in seconds per day. */
export function queueTrendDaily(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
) {
  const byDay = new Map<string, number[]>()
  for (const r of runs) {
    if (r.status === "Skipped") continue
    const key = r.queuedAt.slice(0, 10)
    byDay.set(key, [...(byDay.get(key) ?? []), r.queueSec])
  }
  return cicdDayKeys(days).map((date) => {
    const values = byDay.get(date) ?? []
    return {
      date,
      label: cicdDayLabel(date),
      avg: values.length
        ? Math.round(values.reduce((s, v) => s + v, 0) / values.length)
        : 0,
      p95: Math.round(percentile(values, 95)),
      runs: values.length,
    }
  })
}

/** Failed runs by failure category over the last `days`, largest first. */
export function failureBreakdown(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
) {
  const since = sinceIso(days)
  const counts = new Map<FailureCategory, number>()
  for (const r of runs) {
    if (r.status !== "Failed" || !r.failure || r.queuedAt < since) continue
    counts.set(r.failure.category, (counts.get(r.failure.category) ?? 0) + 1)
  }
  const total = [...counts.values()].reduce((s, n) => s + n, 0)
  return failureCategories
    .map((category) => ({
      category,
      count: counts.get(category) ?? 0,
      sharePct: total
        ? Math.round(((counts.get(category) ?? 0) / total) * 1000) / 10
        : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

/** Billable runner minutes and cost per day, oldest first. */
export function buildMinutesDaily(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
) {
  const rows = new Map(
    cicdDayKeys(days).map((date) => [
      date,
      { date, label: cicdDayLabel(date), minutes: 0, cost: 0 },
    ])
  )
  for (const r of runs) {
    const row = rows.get(r.queuedAt.slice(0, 10))
    if (!row) continue
    row.minutes += r.buildMinutes
    row.cost += r.cost
  }
  return [...rows.values()].map((r) => ({
    ...r,
    minutes: Math.round(r.minutes),
    cost: Math.round(r.cost * 100) / 100,
  }))
}

/** Runner minutes and cost by pool over the last `days`. */
export function buildMinutesByPool(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS
) {
  const since = sinceIso(days)
  const minutes = new Map<string, number>()
  for (const r of runs) {
    if (r.queuedAt < since) continue
    for (const j of runJobs(r)) {
      if (j.manual || j.reusedFromRunId) continue
      const poolId = poolIdForLabel(j.runnerLabel)
      minutes.set(poolId, (minutes.get(poolId) ?? 0) + j.elapsedSec / 60)
    }
  }
  return runnerPoolSeeds.map((p) => ({
    poolId: p.id,
    name: p.name,
    minutes: Math.round(minutes.get(p.id) ?? 0),
    cost: Math.round((minutes.get(p.id) ?? 0) * p.costPerMinute * 100) / 100,
  }))
}

/** Runs, minutes and cost by pipeline over the last `days`, costliest first. */
export function costByPipeline(
  runs: PipelineRun[] = pipelineRuns,
  days = CICD_HISTORY_DAYS,
  list: Pipeline[] = pipelines
) {
  const since = sinceIso(days)
  return list
    .map((p) => {
      const own = runs.filter(
        (r) => r.pipelineId === p.id && r.queuedAt >= since
      )
      return {
        pipelineId: p.id,
        name: p.name,
        runs: own.length,
        minutes: Math.round(own.reduce((s, r) => s + r.buildMinutes, 0)),
        cost: Math.round(own.reduce((s, r) => s + r.cost, 0) * 100) / 100,
      }
    })
    .sort((a, b) => b.cost - a.cost)
}

/** Totals for a window versus the window before it. */
export function runTotals(runs: PipelineRun[] = pipelineRuns, days = 7) {
  const mid = sinceIso(days)
  const start = sinceIso(days * 2)
  const current = runs.filter((r) => r.queuedAt >= mid)
  const previous = runs.filter((r) => r.queuedAt >= start && r.queuedAt < mid)
  const meanOf = (list: PipelineRun[], f: (r: PipelineRun) => number) =>
    list.length ? list.reduce((s, r) => s + f(r), 0) / list.length : 0
  const done = (list: PipelineRun[]) =>
    list.filter((r) => r.status === "Succeeded" || r.status === "Failed")
  return {
    runs: compare(current.length, previous.length),
    successRate: compare(successRate(current) ?? 0, successRate(previous) ?? 0),
    medianDurationSec: compare(
      Math.round(median(done(current).map(runActiveSec))),
      Math.round(median(done(previous).map(runActiveSec)))
    ),
    avgQueueSec: compare(
      Math.round(meanOf(current, (r) => r.queueSec)),
      Math.round(meanOf(previous, (r) => r.queueSec))
    ),
    buildMinutes: compare(
      Math.round(current.reduce((s, r) => s + r.buildMinutes, 0)),
      Math.round(previous.reduce((s, r) => s + r.buildMinutes, 0))
    ),
    cost: compare(
      Math.round(current.reduce((s, r) => s + r.cost, 0) * 100) / 100,
      Math.round(previous.reduce((s, r) => s + r.cost, 0) * 100) / 100
    ),
  }
}

/* -------------------------------------------------------------------------- */
/* DORA                                                                        */
/* -------------------------------------------------------------------------- */

/** Days of DORA history shown; the oldest 60 are backfilled. */
export const DORA_DAYS = 90

/**
 * Backfilled daily figures for the 60 days before the seeded run history.
 * Same shape and scale as the derived days so the 90-day chart is continuous.
 */
function doraBackfill(): DoraDay[] {
  const rng = createRng(8893)
  const keys = cicdDayKeys(DORA_DAYS).slice(0, DORA_DAYS - CICD_HISTORY_DAYS)
  return keys.map((date) => {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    const deployments = weekend
      ? rng() < 0.12
        ? 1
        : 0
      : Math.floor(rng() * 2.6)
    const failures = deployments && rng() < 0.07 ? 1 : 0
    return {
      date,
      label: cicdDayLabel(date),
      deployments,
      leadTimeHours: deployments
        ? Math.round((1.3 + rng() * 2.4) * 10) / 10
        : null,
      failures,
      restoreMinutes: failures ? Math.round(38 + rng() * 150) : null,
      derived: false,
    }
  })
}

const backfill = doraBackfill()

/**
 * Daily DORA inputs for the last 90 days, oldest first. The most recent 30
 * days are derived from production deployments; the 60 before are backfilled
 * (`derived: false`).
 *
 * - Deployment: a Succeeded, Failed or Rolled back deployment into a
 *   production-tier environment, on the day it finished.
 * - Lead time: from the build run being queued (the commit landing) to the
 *   production deployment finishing.
 * - Failure: a production deployment that Failed or was Rolled back.
 * - Restore: from that failure to the next Succeeded deployment of the same
 *   repository into the same environment.
 */
export function doraDaily(
  deployments: CicdDeployment[] = cicdDeployments,
  runs: PipelineRun[] = pipelineRuns,
  arts: Artifact[] = artifacts,
  envs: CicdEnvironment[] = cicdEnvironments
): DoraDay[] {
  const prodIds = new Set(
    envs.filter((e) => e.tier === "production").map((e) => e.id)
  )
  const runById = new Map(runs.map((r) => [r.id, r]))
  const artById = new Map(arts.map((a) => [a.id, a]))
  const prod = deployments
    .filter(
      (d) =>
        prodIds.has(d.envId) &&
        (d.status === "Succeeded" ||
          d.status === "Failed" ||
          d.status === "Rolled back")
    )
    .sort((a, b) => deploymentTime(a).localeCompare(deploymentTime(b)))

  const rows = new Map<
    string,
    { deployments: number; lead: number[]; failures: number; restore: number[] }
  >()
  const row = (key: string) => {
    let r = rows.get(key)
    if (!r) {
      r = { deployments: 0, lead: [], failures: 0, restore: [] }
      rows.set(key, r)
    }
    return r
  }
  prod.forEach((d, i) => {
    const finished = new Date(deploymentTime(d)).getTime()
    const r = row(cicdDayKey(finished))
    r.deployments++
    const build = runById.get(artById.get(d.artifactId)?.runId ?? "")
    if (build && d.status === "Succeeded" && !d.rollbackOf)
      r.lead.push((finished - new Date(build.queuedAt).getTime()) / 3_600_000)
    if (d.status === "Failed" || d.status === "Rolled back") {
      r.failures++
      const next = prod
        .slice(i + 1)
        .find(
          (n) =>
            n.envId === d.envId &&
            n.repoId === d.repoId &&
            n.status === "Succeeded"
        )
      if (next)
        r.restore.push(
          (new Date(deploymentTime(next)).getTime() - finished) / 60_000
        )
    }
  })

  const derived = cicdDayKeys(CICD_HISTORY_DAYS).map((date): DoraDay => {
    const r = rows.get(date)
    return {
      date,
      label: cicdDayLabel(date),
      deployments: r?.deployments ?? 0,
      leadTimeHours: r?.lead.length
        ? Math.round(median(r.lead) * 10) / 10
        : null,
      failures: r?.failures ?? 0,
      restoreMinutes: r?.restore.length
        ? Math.round(r.restore.reduce((s, v) => s + v, 0) / r.restore.length)
        : null,
      derived: true,
    }
  })
  return [...backfill, ...derived]
}

export type DoraKey =
  "deploymentFrequency" | "leadTime" | "changeFailureRate" | "timeToRestore"

export interface DoraMetric {
  key: DoraKey
  label: string
  /** Value over the most recent window. */
  value: number
  unit: string
  tier: DoraTier
  /** Most recent window versus the one before it. */
  comparison: WindowComparison
  /** True when a lower value is better. */
  lowerIsBetter: boolean
  /** One point per day over the 90 days, oldest first; gaps carry forward. */
  series: number[]
  hint: string
}

export const doraTierOrder: DoraTier[] = ["Elite", "High", "Medium", "Low"]

/** Tier thresholds, quoted in tooltips. */
export const doraThresholds: Record<DoraKey, Record<DoraTier, string>> = {
  deploymentFrequency: {
    Elite: "On demand, at least daily",
    High: "At least weekly",
    Medium: "At least monthly",
    Low: "Less than monthly",
  },
  leadTime: {
    Elite: "Under a day",
    High: "Under a week",
    Medium: "Under a month",
    Low: "A month or more",
  },
  changeFailureRate: {
    Elite: "5% or less",
    High: "10% or less",
    Medium: "15% or less",
    Low: "Above 15%",
  },
  timeToRestore: {
    Elite: "Under an hour",
    High: "Under a day",
    Medium: "Under a week",
    Low: "A week or more",
  },
}

function tierFor(key: DoraKey, value: number): DoraTier {
  switch (key) {
    case "deploymentFrequency":
      return value >= 1
        ? "Elite"
        : value >= 1 / 7
          ? "High"
          : value >= 1 / 30
            ? "Medium"
            : "Low"
    case "leadTime":
      return value < 24
        ? "Elite"
        : value < 168
          ? "High"
          : value < 720
            ? "Medium"
            : "Low"
    case "changeFailureRate":
      return value <= 5
        ? "Elite"
        : value <= 10
          ? "High"
          : value <= 15
            ? "Medium"
            : "Low"
    case "timeToRestore":
      return value < 60
        ? "Elite"
        : value < 1440
          ? "High"
          : value < 10_080
            ? "Medium"
            : "Low"
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * The four DORA keys over the last `days` (default 30) with their tier and a
 * comparison against the `days` before. Feed it the client stores' lists.
 */
export function doraMetrics(
  deployments: CicdDeployment[] = cicdDeployments,
  runs: PipelineRun[] = pipelineRuns,
  arts: Artifact[] = artifacts,
  envs: CicdEnvironment[] = cicdEnvironments,
  days = 30
): { metrics: DoraMetric[]; daily: DoraDay[] } {
  const daily = doraDaily(deployments, runs, arts, envs)
  const current = daily.slice(-days)
  const previous = daily.slice(-2 * days, -days)
  const sum = (rows: DoraDay[], f: (d: DoraDay) => number) =>
    rows.reduce((s, d) => s + f(d), 0)
  const meanOf = (rows: DoraDay[], f: (d: DoraDay) => number | null) => {
    const values = rows.map(f).filter((v): v is number => v !== null)
    return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0
  }
  const frequency = (rows: DoraDay[]) =>
    rows.length ? sum(rows, (d) => d.deployments) / rows.length : 0
  const cfr = (rows: DoraDay[]) => {
    const total = sum(rows, (d) => d.deployments)
    return total ? (sum(rows, (d) => d.failures) / total) * 100 : 0
  }
  const carry = (f: (d: DoraDay) => number | null) => {
    let last = meanOf(daily, f)
    return daily.map((d) => {
      const v = f(d)
      if (v !== null) last = v
      return round1(last)
    })
  }
  /** Trailing 7-day change failure rate, so the line is not a row of zeros. */
  const rollingCfr = daily.map((_, i) =>
    round1(cfr(daily.slice(Math.max(0, i - 6), i + 1)))
  )

  const metric = (
    key: DoraKey,
    label: string,
    unit: string,
    cur: number,
    prev: number,
    lowerIsBetter: boolean,
    series: number[],
    hint: string
  ): DoraMetric => ({
    key,
    label,
    value: round1(cur),
    unit,
    tier: tierFor(key, cur),
    comparison: compare(round1(cur), round1(prev)),
    lowerIsBetter,
    series,
    hint,
  })

  return {
    daily,
    metrics: [
      metric(
        "deploymentFrequency",
        "Deployment frequency",
        "per day",
        frequency(current),
        frequency(previous),
        false,
        daily.map((d) => d.deployments),
        "Production deployments per day."
      ),
      metric(
        "leadTime",
        "Lead time for changes",
        "hours",
        meanOf(current, (d) => d.leadTimeHours),
        meanOf(previous, (d) => d.leadTimeHours),
        true,
        carry((d) => d.leadTimeHours),
        "From a commit's build being queued to it running in production."
      ),
      metric(
        "changeFailureRate",
        "Change failure rate",
        "%",
        cfr(current),
        cfr(previous),
        true,
        rollingCfr,
        "Share of production deployments that failed or were rolled back."
      ),
      metric(
        "timeToRestore",
        "Time to restore",
        "minutes",
        meanOf(current, (d) => d.restoreMinutes),
        meanOf(previous, (d) => d.restoreMinutes),
        true,
        carry((d) => d.restoreMinutes),
        "From a failed production deployment to the next good one."
      ),
    ],
  }
}

/** Deployments per day by outcome over the last `days`, oldest first. */
export function deploymentsDaily(
  deployments: CicdDeployment[] = cicdDeployments,
  days = CICD_HISTORY_DAYS,
  envIds?: string[]
) {
  const rows = new Map(
    cicdDayKeys(days).map((date) => [
      date,
      { date, label: cicdDayLabel(date), succeeded: 0, failed: 0, total: 0 },
    ])
  )
  for (const d of deployments) {
    if (envIds && !envIds.includes(d.envId)) continue
    const row = rows.get(deploymentTime(d).slice(0, 10))
    if (!row) continue
    if (d.status === "Succeeded") row.succeeded++
    else if (d.status === "Failed" || d.status === "Rolled back") row.failed++
    else continue
    row.total++
  }
  return [...rows.values()]
}
