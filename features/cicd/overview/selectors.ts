/**
 * Pure derivations for the CI/CD overview. Everything takes the store lists
 * as arguments so the page recomputes when a run, deployment or control
 * changes. No engine or store imports here.
 */

import { pipelineHealthRank, waitingGate } from "@/lib/data/cicd"
import { DAY_MS } from "../kit/format"
import {
  freezeStatus,
  gateStats,
  getRunJob,
  openVulnerabilityCounts,
  pipelineStats,
  runJobs,
  secretHealth,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type CicdSecret,
  type DoraMetric,
  type DoraTier,
  type FlakyTest,
  type Pipeline,
  type PipelineRun,
  type PipelineStats,
  type PolicyGate,
  type Repository,
  type RunJob,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"
import { getUser } from "@/lib/data/users"
import { formatDate } from "@/lib/format"

/* -------------------------------------------------------------------------- */
/* DORA                                                                        */
/* -------------------------------------------------------------------------- */

/** Bands left to right: worst to best. */
export const doraBandOrder: DoraTier[] = ["Low", "Medium", "High", "Elite"]

/**
 * Value range each tier spans, written `[worst edge, best edge]`, used only
 * to place the marker inside its band. The outer edges are display caps.
 */
const doraBandEdges: Record<
  DoraMetric["key"],
  { edges: Record<DoraTier, [number, number]>; log: boolean }
> = {
  deploymentFrequency: {
    log: true,
    edges: {
      Low: [1 / 120, 1 / 30],
      Medium: [1 / 30, 1 / 7],
      High: [1 / 7, 1],
      Elite: [1, 6],
    },
  },
  leadTime: {
    log: true,
    edges: {
      Low: [2160, 720],
      Medium: [720, 168],
      High: [168, 24],
      Elite: [24, 0.5],
    },
  },
  changeFailureRate: {
    log: false,
    edges: {
      Low: [30, 15],
      Medium: [15, 10],
      High: [10, 5],
      Elite: [5, 0],
    },
  },
  timeToRestore: {
    log: true,
    edges: {
      Low: [43_200, 10_080],
      Medium: [10_080, 1440],
      High: [1440, 60],
      Elite: [60, 5],
    },
  },
}

/**
 * Where a DORA value sits on the four-band scale, 0 (worst) to 1 (best).
 * The band comes from the metric's own `tier`; the position inside the band
 * is interpolated between that band's thresholds.
 */
export function doraBandPosition(
  metric: Pick<DoraMetric, "key" | "value" | "tier">
) {
  const { edges, log } = doraBandEdges[metric.key]
  const [worst, best] = edges[metric.tier]
  const scale = (v: number) => (log ? Math.log(Math.max(v, 1e-6)) : v)
  const span = scale(best) - scale(worst)
  const raw = span === 0 ? 0.5 : (scale(metric.value) - scale(worst)) / span
  const within = Math.min(0.9, Math.max(0.1, raw))
  return (doraBandOrder.indexOf(metric.tier) + within) / doraBandOrder.length
}

/** Headline value and unit of a DORA key in the unit a person would say. */
export function formatDoraValue(key: DoraMetric["key"], value: number) {
  switch (key) {
    case "deploymentFrequency":
      return value >= 1
        ? { value: value.toFixed(1), unit: "/ day" }
        : { value: (value * 7).toFixed(1), unit: "/ week" }
    case "leadTime":
      return value >= 48
        ? { value: (value / 24).toFixed(1), unit: "days" }
        : { value: value.toFixed(1), unit: "hours" }
    case "changeFailureRate":
      return { value: value.toFixed(1), unit: "%" }
    case "timeToRestore":
      return value >= 2880
        ? { value: (value / 1440).toFixed(1), unit: "days" }
        : value >= 90
          ? { value: (value / 60).toFixed(1), unit: "hours" }
          : { value: String(Math.round(value)), unit: "min" }
  }
}

/* -------------------------------------------------------------------------- */
/* Runs in flight                                                              */
/* -------------------------------------------------------------------------- */

/** Attention order of the in-flight list: waiting on a person first. */
const flightOrder: Record<string, number> = {
  "Waiting approval": 0,
  Running: 1,
  Queued: 2,
}

export function sortInFlight(runs: PipelineRun[]) {
  return [...runs].sort(
    (a, b) =>
      (flightOrder[a.status] ?? 9) - (flightOrder[b.status] ?? 9) ||
      b.queuedAt.localeCompare(a.queuedAt)
  )
}

/** Jobs doing work right now. */
export function runningJobs(run: PipelineRun) {
  return runJobs(run).filter((j) => j.status === "Running")
}

/**
 * Share of a run's planned work that is done, 0 to 1: finished jobs count in
 * full, running jobs by elapsed over expected. Manual gates carry no work.
 */
export function runProgress(run: PipelineRun) {
  let total = 0
  let done = 0
  for (const j of runJobs(run)) {
    if (j.manual || j.status === "Skipped" || j.status === "Canceled") continue
    const planned = Math.max(1, j.durationSec)
    total += planned
    if (j.status === "Succeeded" || j.status === "Failed") done += planned
    else if (j.status === "Running")
      done += Math.min(planned * 0.97, j.elapsedSec)
  }
  return total ? Math.min(1, done / total) : 0
}

/* -------------------------------------------------------------------------- */
/* Pipeline wall                                                               */
/* -------------------------------------------------------------------------- */

export interface PipelineTile {
  pipeline: Pipeline
  stats: PipelineStats
  runs: PipelineRun[]
  /** Success rate over the page period; null without a finished run. */
  successRate: number | null
  runsInPeriod: number
}

/** Every pipeline with its stats, worst health first. */
export function pipelineTiles(
  pipelines: Pipeline[],
  runs: PipelineRun[],
  days: number
): PipelineTile[] {
  const since = new Date(NOW.getTime() - days * DAY_MS).toISOString()
  return pipelines
    .map((pipeline) => {
      const own = runs.filter((r) => r.pipelineId === pipeline.id)
      const inPeriod = own.filter((r) => r.queuedAt >= since)
      const settled = inPeriod.filter(
        (r) => r.status === "Succeeded" || r.status === "Failed"
      )
      return {
        pipeline,
        stats: pipelineStats(pipeline, runs),
        runs: own,
        runsInPeriod: inPeriod.length,
        successRate: settled.length
          ? Math.round(
              (settled.filter((r) => r.status === "Succeeded").length /
                settled.length) *
                1000
            ) / 10
          : null,
      }
    })
    .sort(
      (a, b) =>
        pipelineHealthRank[a.stats.health] -
          pipelineHealthRank[b.stats.health] ||
        b.stats.failureStreak - a.stats.failureStreak ||
        (a.successRate ?? 101) - (b.successRate ?? 101) ||
        a.pipeline.name.localeCompare(b.pipeline.name)
    )
}

/* -------------------------------------------------------------------------- */
/* Needs attention                                                             */
/* -------------------------------------------------------------------------- */

export type AttentionSeverity = "critical" | "warning" | "info"

export type AttentionKind =
  | "approval"
  | "pipeline"
  | "environment"
  | "freeze"
  | "secret"
  | "gate"
  | "vulnerability"
  | "flaky"
  | "runner"

export interface AttentionItem {
  id: string
  kind: AttentionKind
  severity: AttentionSeverity
  title: string
  detail: string
  href: string
  /** Short verb for the row's link: "Review", "Rotate"... */
  action: string
  /** Higher sorts first within the list. */
  score: number
}

export interface AttentionInput {
  runs: PipelineRun[]
  deployments: CicdDeployment[]
  environments: CicdEnvironment[]
  pipelines: Pipeline[]
  repositories: Repository[]
  artifacts: Artifact[]
  secrets: CicdSecret[]
  gates: PolicyGate[]
  freezeWindows: CicdFreezeWindow[]
  flakyTests: FlakyTest[]
  runners: Runner[]
  pools: RunnerPool[]
  /** Window for gate blocks, in days. */
  days: number
}

const severityBase: Record<AttentionSeverity, number> = {
  critical: 300,
  warning: 200,
  info: 100,
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

const name = (userId?: string) => getUser(userId)?.name ?? "someone"

/**
 * Everything on the delivery path that wants a person, ranked: broken
 * production paths and exposed risk first, then things waiting on a decision,
 * then hygiene. Every item links to the exact place to act.
 */
export function attentionItems(input: AttentionInput): AttentionItem[] {
  const {
    runs,
    deployments,
    environments,
    pipelines,
    repositories,
    artifacts,
    secrets,
    gates,
    freezeWindows,
    flakyTests,
    runners,
    pools,
    days,
  } = input
  const out: AttentionItem[] = []
  const push = (item: Omit<AttentionItem, "score"> & { weight: number }) => {
    const { weight, ...rest } = item
    out.push({ ...rest, score: severityBase[item.severity] + weight })
  }
  const envById = new Map(environments.map((e) => [e.id, e]))
  const pipelineById = new Map(pipelines.map((p) => [p.id, p]))
  const repoById = new Map(repositories.map((r) => [r.id, r]))

  // Approvals: runs parked at a gate, and standalone deployments.
  for (const run of runs) {
    if (run.status !== "Waiting approval") continue
    const gate = waitingGate(run)
    const env = envById.get(gate?.environmentId ?? "")
    const approved =
      gate?.approvals.filter((a) => a.status === "Approved").length ?? 0
    const pipeline = pipelineById.get(run.pipelineId)
    push({
      id: `approval-${run.id}`,
      kind: "approval",
      severity: "warning",
      title: `${pipeline?.name ?? run.pipelineId} #${run.number} is waiting on approval`,
      detail: [
        run.version,
        env ? `deploy to ${env.name}` : gate?.name,
        gate ? `${approved} of ${gate.requiredApprovals} approvals` : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/cicd/runs/${run.id}`,
      action: "Review",
      weight: env?.tier === "production" ? 80 : 60,
    })
  }
  for (const dep of deployments) {
    if (dep.status !== "Waiting approval" || dep.runId) continue
    const env = envById.get(dep.envId)
    const approved = dep.approvals.filter((a) => a.status === "Approved").length
    push({
      id: `approval-${dep.id}`,
      kind: "approval",
      severity: "warning",
      title: `${repoById.get(dep.repoId)?.name ?? dep.repoId} ${dep.version} is waiting on approval`,
      detail: `Manual deploy to ${env?.name ?? dep.envId} · ${approved} of ${dep.requiredApprovals} approvals`,
      href: `/cicd/environments?deployment=${dep.id}`,
      action: "Review",
      weight: env?.tier === "production" ? 78 : 58,
    })
  }

  // Default-branch pipelines whose latest settled run failed.
  for (const pipeline of pipelines) {
    if (!pipeline.enabled) continue
    const repo = repoById.get(pipeline.repoId)
    const settled = runs
      .filter(
        (r) =>
          r.pipelineId === pipeline.id &&
          (r.status === "Succeeded" || r.status === "Failed") &&
          (r.branch === (repo?.defaultBranch ?? "main") ||
            r.trigger.kind === "tag" ||
            r.trigger.kind === "schedule")
      )
      .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))
    let streak = 0
    for (const r of settled) {
      if (r.status !== "Failed") break
      streak++
    }
    if (!streak) continue
    const last = settled[0]
    const job = last.failure ? getRunJob(last, last.failure.jobId) : undefined
    push({
      id: `pipeline-${pipeline.id}`,
      kind: "pipeline",
      severity: streak >= 2 ? "critical" : "warning",
      title:
        streak >= 2
          ? `${pipeline.name} has failed ${streak} runs in a row`
          : `${pipeline.name} failed its last run`,
      detail: [
        last.branch,
        last.failure?.category,
        job ? `at ${job.name}` : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/cicd/pipelines/${pipeline.id}`,
      action: "Open",
      weight: 40 + Math.min(streak, 9) * 4 + (pipeline.kind === "CD" ? 6 : 0),
    })
  }

  // Environments: unhealthy or locked.
  for (const env of environments) {
    const unhealthy = env.health !== "Healthy"
    if (!unhealthy && !env.lock) continue
    const severity: AttentionSeverity =
      env.health === "Outage"
        ? "critical"
        : env.tier === "production" && unhealthy
          ? "critical"
          : "warning"
    push({
      id: `environment-${env.id}`,
      kind: "environment",
      severity,
      title:
        unhealthy && env.lock
          ? `${env.name} is ${env.health.toLowerCase()} and locked`
          : unhealthy
            ? `${env.name} is ${env.health.toLowerCase()}`
            : `${env.name} is locked`,
      detail: env.lock
        ? `Locked by ${name(env.lock.lockedById)}: ${env.lock.reason}`
        : `${env.region} · ${env.cluster}`,
      href: `/cicd/environments?env=${env.id}`,
      action: "Open",
      weight: env.tier === "production" ? 70 : 30,
    })
  }

  // Freeze windows in force.
  for (const window of freezeWindows) {
    if (freezeStatus(window) !== "Active") continue
    const names = window.envIds
      .map((id) => envById.get(id)?.name ?? id)
      .join(", ")
    push({
      id: `freeze-${window.id}`,
      kind: "freeze",
      severity: "info",
      title: `Freeze "${window.name}" is in force`,
      detail: `Holds deploys to ${names} until ${formatDate(window.end)} · ${plural(window.exceptions.length, "exception")}`,
      href: `/cicd/controls?tab=freezes&freeze=${window.id}`,
      action: "View",
      weight: 50,
    })
  }

  // Secrets past or near their rotation date.
  for (const secret of secrets) {
    const health = secretHealth(secret)
    if (health === "Valid") continue
    const used = plural(secret.usedByPipelineIds.length, "pipeline")
    push({
      id: `secret-${secret.id}`,
      kind: "secret",
      severity:
        health === "Expired"
          ? "critical"
          : health === "Expiring"
            ? "warning"
            : "info",
      title:
        health === "Expired"
          ? `${secret.name} has expired`
          : health === "Expiring"
            ? `${secret.name} expires ${secret.expiresAt ? formatDate(secret.expiresAt) : "soon"}`
            : `${secret.name} is overdue for rotation`,
      detail:
        health === "Stale"
          ? `Last rotated ${formatDate(secret.lastRotated)} · used by ${used}`
          : `${secret.scope} secret · used by ${used}`,
      href: `/cicd/controls?tab=secrets&secret=${secret.id}`,
      action: "Rotate",
      weight: 20 + Math.min(secret.usedByPipelineIds.length, 10),
    })
  }

  // Gates that blocked runs in the window.
  for (const gate of gates) {
    const stats = gateStats(gate, runs, days)
    if (!stats.blocked) continue
    push({
      id: `gate-${gate.id}`,
      kind: "gate",
      severity: stats.blocked >= 3 ? "warning" : "info",
      title: `${gate.name} blocked ${plural(stats.blocked, "run")}`,
      detail: `${gate.category} gate · ${stats.passRatePct}% pass rate over ${days} days`,
      href: `/cicd/controls?gate=${gate.id}`,
      action: "Inspect",
      weight: 10 + Math.min(stats.blocked, 20),
    })
  }

  // Open critical findings on artifacts that are running somewhere.
  for (const artifact of artifacts) {
    if (!artifact.deployedEnvIds.length) continue
    const critical = openVulnerabilityCounts(artifact).Critical
    if (!critical) continue
    const envNames = artifact.deployedEnvIds
      .map((id) => envById.get(id)?.name ?? id)
      .join(", ")
    const inProd = artifact.deployedEnvIds.some(
      (id) => envById.get(id)?.tier === "production"
    )
    push({
      id: `vulnerability-${artifact.id}`,
      kind: "vulnerability",
      severity: "critical",
      title: `${artifact.name} ${artifact.version} runs with ${plural(critical, "open critical CVE")}`,
      detail: `Deployed to ${envNames}${artifact.quarantined ? " · quarantined" : ""}`,
      href: `/cicd/artifacts?artifact=${artifact.id}`,
      action: "Triage",
      weight: inProd ? 90 : 50,
    })
  }

  // Flaky tests that are still in the path of every run.
  flakyTests
    .filter((t) => !t.quarantined && t.flakeRatePct >= 10)
    .sort((a, b) => b.flakeRatePct - a.flakeRatePct)
    .slice(0, 3)
    .forEach((test) =>
      push({
        id: `flaky-${test.id}`,
        kind: "flaky",
        severity: "warning",
        title: `${test.name} flakes on ${test.flakeRatePct}% of runs`,
        detail: `${test.suite} · ${plural(test.affectedRunIds.length, "run")} retried or failed · not quarantined`,
        href: `/cicd/tests?test=${test.id}`,
        action: "Quarantine",
        weight: Math.min(30, Math.round(test.flakeRatePct)),
      })
    )

  // Runner pools with capacity missing.
  for (const pool of pools) {
    const offline = runners.filter(
      (r) => r.poolId === pool.id && r.status === "Offline"
    )
    if (!offline.length) continue
    const size = runners.filter((r) => r.poolId === pool.id).length
    push({
      id: `runner-${pool.id}`,
      kind: "runner",
      severity: offline.length * 2 >= size ? "warning" : "info",
      title: `${plural(offline.length, "runner")} offline in ${pool.name}`,
      detail:
        offline.find((r) => r.note)?.note ??
        `${offline.map((r) => r.name).join(", ")}`,
      href:
        offline.length === 1
          ? `/cicd/runners?runner=${offline[0].id}`
          : `/cicd/runners?pool=${pool.id}`,
      action: "Open",
      weight: 5 + offline.length,
    })
  }

  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

/* -------------------------------------------------------------------------- */
/* Deployment lanes                                                            */
/* -------------------------------------------------------------------------- */

export interface LaneWindow {
  startMs: number
  endMs: number
  /** One entry per day in the window, oldest first. */
  days: { key: string; startMs: number; weekend: boolean; label: string }[]
}

/** Whole UTC days ending with today, plus the rest of today as headroom. */
export function laneWindow(days: number): LaneWindow {
  const today = Date.UTC(
    NOW.getUTCFullYear(),
    NOW.getUTCMonth(),
    NOW.getUTCDate()
  )
  const startMs = today - (days - 1) * DAY_MS
  return {
    startMs,
    endMs: today + DAY_MS,
    days: Array.from({ length: days }, (_, i) => {
      const ms = startMs + i * DAY_MS
      const d = new Date(ms)
      const weekday = d.getUTCDay()
      return {
        key: d.toISOString().slice(0, 10),
        startMs: ms,
        weekend: weekday === 0 || weekday === 6,
        label: d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }),
      }
    }),
  }
}

/** Freeze windows that overlap the lane window for one environment. */
export function freezeSpans(
  envId: string,
  windows: CicdFreezeWindow[],
  lane: LaneWindow
) {
  return windows
    .filter((w) => w.envIds.includes(envId))
    .map((w) => ({
      window: w,
      startMs: Math.max(lane.startMs, new Date(w.start).getTime()),
      endMs: Math.min(lane.endMs, new Date(w.end).getTime()),
    }))
    .filter((s) => s.endMs > s.startMs)
}

/* -------------------------------------------------------------------------- */
/* Where the minutes go                                                        */
/* -------------------------------------------------------------------------- */

/** Runner minutes by job kind over the last `days`, largest first. */
export function minutesByJobKind(runs: PipelineRun[], days: number) {
  const since = new Date(NOW.getTime() - days * DAY_MS).toISOString()
  const minutes = new Map<RunJob["kind"], number>()
  for (const run of runs) {
    if (run.queuedAt < since) continue
    for (const job of runJobs(run)) {
      if (job.manual || job.reusedFromRunId) continue
      minutes.set(job.kind, (minutes.get(job.kind) ?? 0) + job.elapsedSec / 60)
    }
  }
  return [...minutes.entries()]
    .map(([kind, value]) => ({ kind, minutes: Math.round(value) }))
    .filter((row) => row.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
}
