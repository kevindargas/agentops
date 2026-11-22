import {
  isRunActive,
  pipelineJobs,
  poolIdForLabel,
  runActiveSec,
  runJobs,
  type JobKind,
  type Pipeline,
  type PipelineRun,
  type PipelineTrigger,
  type Repository,
} from "@/lib/data/cicd"

/**
 * Pipeline-level selectors used by the list and the record. All take the run
 * list as a parameter so they recount from `runStore.use()`.
 */

const settled = (r: PipelineRun) =>
  r.status === "Succeeded" || r.status === "Failed"

const mean = (values: number[]) =>
  values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0

/** Runs of one pipeline, newest first. */
export function ownRuns(pipelineId: string, runs: PipelineRun[]) {
  return runs
    .filter((r) => r.pipelineId === pipelineId)
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))
}

/** Latest run on the repository's default branch. */
export function defaultBranchRun(
  pipeline: Pipeline,
  repo: Repository | undefined,
  runs: PipelineRun[]
) {
  const branch = repo?.defaultBranch ?? "main"
  const own = ownRuns(pipeline.id, runs)
  return own.find((r) => r.branch === branch && !isRunActive(r) && settled(r))
}

/** Branches the repository has run on, most recent first, default first. */
export function branchesForRepo(
  repo: Repository | undefined,
  runs: PipelineRun[]
) {
  const seen = new Set<string>()
  const def = repo?.defaultBranch ?? "main"
  seen.add(def)
  for (const r of runs) {
    if (r.repoId !== repo?.id) continue
    if (r.branch.startsWith("refs/")) continue
    seen.add(r.branch)
    if (seen.size >= 12) break
  }
  return [...seen]
}

/** Newest run each trigger kind started. */
export function lastRunForTrigger(
  kind: PipelineTrigger["kind"],
  pipelineId: string,
  runs: PipelineRun[]
) {
  return ownRuns(pipelineId, runs).find((r) => r.trigger.kind === kind)
}

export interface StageDurationRow {
  runId: string
  label: string
  [stageId: string]: string | number
}

/**
 * Job minutes per stage for the most recent finished runs, oldest first.
 * Approval gates are left out: their time is waiting, not work.
 */
export function stageDurations(
  pipeline: Pipeline,
  runs: PipelineRun[],
  count = 14
): StageDurationRow[] {
  return ownRuns(pipeline.id, runs)
    .filter(settled)
    .slice(0, count)
    .reverse()
    .map((run) => {
      const row: StageDurationRow = { runId: run.id, label: `#${run.number}` }
      for (const stage of pipeline.stages) {
        const match = run.stages.find((s) => s.id === stage.id)
        const sec = (match?.jobs ?? [])
          .filter(
            (j) =>
              j.kind !== "approval" &&
              (j.status === "Succeeded" || j.status === "Failed")
          )
          .reduce((s, j) => s + j.durationSec, 0)
        row[stage.id] = Math.round((sec / 60) * 10) / 10
      }
      return row
    })
}

export interface JobInsight {
  defId: string
  name: string
  kind: JobKind
  runsOn: string
  /** Executions in the window (matrix instances count separately). */
  executions: number
  avgSec: number
  maxSec: number
  failures: number
  failRatePct: number
  avgQueueSec: number
}

/** Per-definition job figures over the newest `window` finished runs. */
export function jobInsights(
  pipeline: Pipeline,
  runs: PipelineRun[],
  window = 30
): JobInsight[] {
  const recent = ownRuns(pipeline.id, runs).filter(settled).slice(0, window)
  return pipelineJobs(pipeline)
    .filter((def) => def.kind !== "approval")
    .map((def) => {
      const jobs = recent.flatMap((r) =>
        runJobs(r).filter(
          (j) =>
            j.defId === def.id &&
            !j.reusedFromRunId &&
            (j.status === "Succeeded" || j.status === "Failed")
        )
      )
      const ok = jobs.filter((j) => j.status === "Succeeded")
      const failures = jobs.length - ok.length
      return {
        defId: def.id,
        name: def.name,
        kind: def.kind,
        runsOn: def.runsOn,
        executions: jobs.length,
        avgSec: Math.round(mean(ok.map((j) => j.durationSec))),
        maxSec: Math.round(Math.max(0, ...ok.map((j) => j.durationSec))),
        failures,
        failRatePct: jobs.length
          ? Math.round((failures / jobs.length) * 1000) / 10
          : 0,
        avgQueueSec: Math.round(mean(jobs.map((j) => j.queuedSec))),
      }
    })
}

/** Mean seconds finished runs spent parked at approval gates. */
export function gateWait(pipeline: Pipeline, runs: PipelineRun[]) {
  const gated = ownRuns(pipeline.id, runs)
    .filter(settled)
    .slice(0, 30)
    .map((r) => Math.max(0, r.durationSec - runActiveSec(r)))
    .filter((sec) => sec > 0)
  return { runs: gated.length, avgSec: Math.round(mean(gated)) }
}

export interface Bottleneck {
  kind: "gate" | "queue" | "job" | "failures"
  headline: string
  detail: string
  suggestion: string
  /** Seconds the bottleneck costs a typical run. */
  costSec: number
  /** Share of the typical run it accounts for, 0 to 100. */
  sharePct: number
  href?: string
  hrefLabel?: string
  /** Job definition to highlight in the graph. */
  jobId?: string
}

const jobAdvice: Partial<Record<JobKind, string>> = {
  test: "Split the suite across a matrix of shards so the slowest shard, not the whole suite, sets the pace.",
  integration:
    "Start service containers once per run and share them between suites, or move this job to a larger runner pool.",
  build:
    "Mount the layer cache from the previous image and build only the changed targets.",
  eval: "Sample the dataset on pull requests and keep the full evaluation for the default branch.",
  scan: "Scan only the changed layers on pull requests and keep the full scan for the default branch.",
  deploy:
    "Shorten the bake time between rollout steps, or switch the strategy to canary with automated analysis.",
  smoke: "Run the smoke probes in parallel instead of one after another.",
  lint: "Cache the toolchain and lint only the files a change touches.",
  publish: "Push layers in parallel and sign after the push, not before.",
  package:
    "Reuse the build output from the previous job instead of rebuilding.",
  plan: "Split the plan per workspace so unchanged workspaces are skipped.",
}

/**
 * The single largest contributor to a run's wall time, with one concrete
 * change. Compares approval waiting, queue time and the slowest job.
 */
export function findBottleneck(
  pipeline: Pipeline,
  runs: PipelineRun[],
  p50Sec: number,
  avgQueueSec: number
): Bottleneck | undefined {
  const insights = jobInsights(pipeline, runs).filter((j) => j.executions > 0)
  if (!insights.length || p50Sec <= 0) return undefined
  const slowest = [...insights].sort((a, b) => b.avgSec - a.avgSec)[0]
  const flakiest = [...insights].sort(
    (a, b) => b.failRatePct - a.failRatePct
  )[0]
  const gate = gateWait(pipeline, runs)
  const gateJob = pipelineJobs(pipeline).find((j) => j.manual)
  const share = (sec: number) =>
    Math.min(100, Math.round((sec / Math.max(1, p50Sec)) * 100))

  if (gate.runs >= 3 && gate.avgSec > p50Sec && gateJob) {
    return {
      kind: "gate",
      headline: `Approval at ${gateJob.name} is the wait`,
      detail: `Gated runs sit ${fmt(gate.avgSec)} on average before someone approves, against ${fmt(p50Sec)} of actual work.`,
      suggestion:
        "Add a second approver group or an approval reminder for this environment, so a release does not wait on one person.",
      costSec: gate.avgSec,
      sharePct: Math.round((gate.avgSec / (gate.avgSec + p50Sec)) * 100),
      href: gateJob.environmentId
        ? `/cicd/environments?env=${gateJob.environmentId}`
        : "/cicd/environments",
      hrefLabel: "Environment protection",
      jobId: gateJob.id,
    }
  }
  if (flakiest && flakiest.failRatePct >= 20 && flakiest.executions >= 5) {
    return {
      kind: "failures",
      headline: `${flakiest.name} fails ${flakiest.failRatePct}% of the time`,
      detail: `${flakiest.failures} of ${flakiest.executions} recent executions failed, and every failure costs a full rerun of ${fmt(p50Sec)}.`,
      suggestion:
        "Check Test Insights for flaky tests in this job and quarantine them, or make the job retry once on infrastructure errors.",
      costSec: Math.round((flakiest.failRatePct / 100) * p50Sec),
      sharePct: Math.round(flakiest.failRatePct),
      href: "/cicd/tests",
      hrefLabel: "Test Insights",
      jobId: flakiest.defId,
    }
  }
  if (avgQueueSec > slowest.avgSec * 0.5 && avgQueueSec > 45) {
    return {
      kind: "queue",
      headline: "Runs wait for a runner",
      detail: `Runs queue ${fmt(avgQueueSec)} on average before the first job starts, ${share(avgQueueSec)}% of a typical ${fmt(p50Sec)} run.`,
      suggestion: `Raise the autoscale maximum of the ${slowest.runsOn} pool or move short jobs to a hosted pool.`,
      costSec: avgQueueSec,
      sharePct: share(avgQueueSec),
      href: `/cicd/runners?pool=${poolIdForLabel(slowest.runsOn)}`,
      hrefLabel: "Runner pool",
    }
  }
  return {
    kind: "job",
    headline: `${slowest.name} sets the pace`,
    detail: `It averages ${fmt(slowest.avgSec)}, ${share(slowest.avgSec)}% of a typical ${fmt(p50Sec)} run, and peaks at ${fmt(slowest.maxSec)}.`,
    suggestion:
      jobAdvice[slowest.kind] ??
      "Split the job so its slowest step runs in parallel with the rest.",
    costSec: slowest.avgSec,
    sharePct: share(slowest.avgSec),
    jobId: slowest.defId,
  }
}

function fmt(sec: number) {
  if (sec >= 3600) {
    const h = Math.floor(sec / 3600)
    const m = Math.round((sec % 3600) / 60)
    return m ? `${h}h ${m}m` : `${h}h`
  }
  if (sec >= 60) {
    const m = Math.floor(sec / 60)
    const s = Math.round(sec % 60)
    return s ? `${m}m ${s}s` : `${m}m`
  }
  return `${Math.round(sec)}s`
}
