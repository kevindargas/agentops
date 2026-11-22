import {
  TRANSIENT_FAILURES,
  cicdHash,
  flattenJobLog,
  getJobLog,
  getRunJob,
  isJobDone,
  isRunActive,
  runJobs,
  type FailureCategory,
  type LogLine,
  type PipelineRun,
  type Repository,
  type RunJob,
} from "@/lib/data/cicd"

/**
 * Selectors local to the Runs pages. Everything here is pure and derived from
 * the run (or the run list) passed in, so the views recompute as the engine
 * advances the store.
 */

/* -------------------------------------------------------------------------- */
/* Identity and navigation                                                     */
/* -------------------------------------------------------------------------- */

/** Every attempt of one run number, first attempt first. */
export function runAttempts(run: PipelineRun, runs: PipelineRun[]) {
  const list = runs.filter(
    (r) => r.pipelineId === run.pipelineId && r.number === run.number
  )
  if (!list.some((r) => r.id === run.id)) list.push(run)
  return list.sort((a, b) => a.attempt - b.attempt)
}

/** The run before and after this one in the same pipeline. */
export function adjacentRuns(run: PipelineRun, runs: PipelineRun[]) {
  const key = (r: PipelineRun) => r.number * 1000 + r.attempt
  const own = runs
    .filter((r) => r.pipelineId === run.pipelineId && r.id !== run.id)
    .sort((a, b) => key(a) - key(b))
  const at = key(run)
  return {
    older: [...own].reverse().find((r) => key(r) < at),
    newer: own.find((r) => key(r) > at),
  }
}

/** A run the given user triggered or authored. */
export function isRunMine(run: PipelineRun, userId: string) {
  return run.trigger.actorId === userId || run.commit.authorId === userId
}

/**
 * The job to open when the URL names none: the failing job, then the gate
 * that is waiting, then whatever is running, then the first job.
 */
export function defaultJobId(run: PipelineRun) {
  const jobs = runJobs(run)
  if (run.failure && jobs.some((j) => j.id === run.failure?.jobId))
    return run.failure.jobId
  return (
    jobs.find((j) => j.status === "Failed") ??
    jobs.find((j) => j.status === "Waiting approval") ??
    jobs.find((j) => j.status === "Running") ??
    jobs.find((j) => j.status === "Queued") ??
    jobs[0]
  )?.id
}

/** Why a job never ran, as a sentence for its empty state. */
export function idleJobReason(run: PipelineRun, job: RunJob) {
  const names = job.needs
    .map((id) => getRunJob(run, id))
    .filter((j): j is RunJob => Boolean(j))
  if (job.status === "Skipped") {
    const failed = names.filter((j) => j.status === "Failed" && !j.allowFailure)
    if (failed.length)
      return `Skipped because ${failed.map((j) => j.name).join(", ")} failed.`
    const upstream = names.filter(
      (j) => j.status === "Skipped" || j.status === "Canceled"
    )
    if (upstream.length)
      return `Skipped because ${upstream.map((j) => j.name).join(", ")} did not run.`
    if (run.status === "Skipped")
      return "The whole run was skipped: nothing in the commit matched the pipeline's path filters."
    return "Skipped on this ref: the job only runs on the default branch and on tags."
  }
  if (job.status === "Canceled")
    return "The run was canceled before this job produced any output."
  if (job.status === "Pending") {
    const open = names.filter((j) => !isJobDone(j))
    return open.length
      ? `Waiting for ${open.map((j) => j.name).join(", ")} to finish.`
      : "Waiting for the stage before it to finish."
  }
  if (job.status === "Queued")
    return `Waiting for a free runner with the label ${job.runnerLabel}.`
  return undefined
}

/* -------------------------------------------------------------------------- */
/* Timeline                                                                    */
/* -------------------------------------------------------------------------- */

export interface TimelineRow {
  job: RunJob
  stageId: string
  stageName: string
  /** Seconds after the run started that the job became ready for a runner. */
  queueStart?: number
  /** Seconds after the run started that the job began (actual or expected). */
  start?: number
  /** End of the work done so far. */
  ranEnd?: number
  /** Expected end; equals `ranEnd` for finished jobs. */
  expectedEnd?: number
  /** Start and end are projections: the job has not started yet. */
  estimated: boolean
  /** Part of the chain of jobs that decides when the run ends. */
  critical: boolean
  /** A manual gate whose wait is drawn compressed. */
  compressed: boolean
}

export interface TimelineModel {
  rows: TimelineRow[]
  /** Seconds on the real axis. */
  totalSec: number
  /** Position of "now" for runs in flight. */
  nowSec?: number
  /** Real seconds to a 0..1 position, with long gate waits compressed. */
  position: (sec: number) => number
  /** Axis ticks: 0..1 position plus the real second it stands for. */
  ticks: { at: number; sec: number }[]
  hasCompression: boolean
  criticalSec: number
}

/**
 * Lay a run's jobs out on one time axis. Finished and running jobs use what
 * the engine recorded; jobs that have not started are projected from their
 * needs and typical duration. Hours parked at a manual gate would flatten
 * everything else, so each long gate is compressed to a fixed slice of the
 * axis and flagged for the view to draw as a break.
 */
export function timelineModel(run: PipelineRun): TimelineModel {
  const active = isRunActive(run)
  const nowSec = active ? run.durationSec : undefined
  const ends = new Map<string, number>()
  const rows: TimelineRow[] = []

  for (const stage of run.stages) {
    for (const job of stage.jobs) {
      const row: TimelineRow = {
        job,
        stageId: stage.id,
        stageName: stage.name,
        estimated: false,
        critical: false,
        compressed: false,
      }
      if (job.startOffsetSec !== undefined) {
        row.start = job.startOffsetSec
        row.queueStart = Math.max(0, job.startOffsetSec - job.queuedSec)
        const done = isJobDone(job)
        row.ranEnd =
          row.start + (done ? job.durationSec : Math.max(0, job.elapsedSec))
        row.expectedEnd = done
          ? row.ranEnd
          : row.start + Math.max(job.durationSec, job.elapsedSec)
      } else if (
        active &&
        (job.status === "Pending" || job.status === "Queued")
      ) {
        const ready = Math.max(
          nowSec ?? 0,
          ...job.needs.map((id) => ends.get(id) ?? 0)
        )
        row.estimated = true
        row.start = ready
        row.expectedEnd = ready + job.durationSec
      }
      if (row.expectedEnd !== undefined) ends.set(job.id, row.expectedEnd)
      rows.push(row)
    }
  }

  const totalSec = Math.max(
    1,
    nowSec ?? 0,
    active ? 0 : run.durationSec,
    ...rows.map((r) => r.expectedEnd ?? 0)
  )

  // Critical path: walk back from the job that ends last through whichever
  // dependency ended last.
  const byId = new Map(rows.map((r) => [r.job.id, r]))
  let cursor = rows
    .filter((r) => r.expectedEnd !== undefined)
    .sort((a, b) => (b.expectedEnd ?? 0) - (a.expectedEnd ?? 0))[0]
  let criticalSec = 0
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor.job.id)) {
    seen.add(cursor.job.id)
    cursor.critical = true
    if (!cursor.job.manual)
      criticalSec += (cursor.expectedEnd ?? 0) - (cursor.start ?? 0)
    const next: TimelineRow | undefined = cursor.job.needs
      .map((id) => byId.get(id))
      .filter((r): r is TimelineRow => r?.expectedEnd !== undefined)
      .sort((a, b) => (b.expectedEnd ?? 0) - (a.expectedEnd ?? 0))[0]
    cursor = next
  }

  // Compress long gate waits.
  const gateRows = rows.filter(
    (r) => r.job.manual && r.start !== undefined && r.expectedEnd !== undefined
  )
  const gateTotal = gateRows.reduce(
    (s, r) => s + ((r.expectedEnd ?? 0) - (r.start ?? 0)),
    0
  )
  const workSec = Math.max(60, totalSec - gateTotal)
  const cap = Math.max(45, workSec * 0.12)
  const breaks = gateRows
    .map((r) => ({
      row: r,
      from: r.start ?? 0,
      to: r.expectedEnd ?? 0,
    }))
    .filter((b) => b.to - b.from > cap * 1.5)
    .sort((a, b) => a.from - b.from)
  for (const b of breaks) b.row.compressed = true

  const display = (sec: number) => {
    let out = sec
    for (const b of breaks) {
      if (sec <= b.from) break
      const inside = Math.min(sec, b.to) - b.from
      const length = b.to - b.from
      out -= inside - (inside / length) * cap
    }
    return out
  }
  const displayTotal = Math.max(1, display(totalSec))
  const position = (sec: number) =>
    Math.min(1, Math.max(0, display(sec) / displayTotal))

  const invert = (target: number) => {
    let lo = 0
    let hi = totalSec
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (display(mid) < target) lo = mid
      else hi = mid
    }
    return Math.round(hi)
  }
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((at) => ({
    at,
    sec: at === 0 ? 0 : at === 1 ? totalSec : invert(at * displayTotal),
  }))

  return {
    rows,
    totalSec,
    nowSec,
    position,
    ticks,
    hasCompression: breaks.length > 0,
    criticalSec: Math.round(criticalSec),
  }
}

/* -------------------------------------------------------------------------- */
/* Failure analysis                                                            */
/* -------------------------------------------------------------------------- */

/** True when a retry is expected to pass without a code change. */
export function isTransientFailure(category: FailureCategory) {
  return TRANSIENT_FAILURES.includes(category)
}

/**
 * The lines that explain a failure: every error line of the failing step,
 * led by the command that produced them.
 */
export function failureExcerpt(run: PipelineRun, limit = 8): LogLine[] {
  if (!run.failure) return []
  const log = getJobLog(run, run.failure.jobId)
  const step =
    log.find((s) => s.stepId === run.failure?.stepId) ??
    log.find((s) => s.lines.some((l) => l.level === "error"))
  const lines = step?.lines ?? flattenJobLog(log)
  const errors = lines.filter((l) => l.level === "error")
  if (!errors.length) return lines.slice(-Math.min(limit, 4))
  const command = [...lines]
    .reverse()
    .find((l) => l.level === "cmd" && l.n < errors[0].n)
  return [...(command ? [command] : []), ...errors].slice(0, limit)
}

/** Number of the first error line of a job's log, for "jump to first error". */
export function firstErrorLine(run: PipelineRun, jobId: string) {
  return flattenJobLog(getJobLog(run, jobId)).find((l) => l.level === "error")
    ?.n
}

/**
 * Earlier failures of the same pipeline that look like this one: same
 * category first, and among those the same test or job before the rest.
 */
export function similarFailures(
  run: PipelineRun,
  runs: PipelineRun[],
  limit = 4
) {
  const failure = run.failure
  if (!failure) return []
  const defId = (r: PipelineRun) =>
    r.failure ? getRunJob(r, r.failure.jobId)?.defId : undefined
  const ownDef = defId(run)
  return runs
    .filter(
      (r) =>
        r.id !== run.id &&
        r.pipelineId === run.pipelineId &&
        r.failure?.category === failure.category &&
        !(r.number === run.number && r.attempt > run.attempt)
    )
    .map((r) => ({
      run: r,
      score:
        (failure.testName && r.failure?.testName === failure.testName ? 4 : 0) +
        (failure.gateId && r.failure?.gateId === failure.gateId ? 2 : 0) +
        (defId(r) === ownDef ? 1 : 0),
    }))
    .sort(
      (a, b) =>
        b.score - a.score || b.run.queuedAt.localeCompare(a.run.queuedAt)
    )
    .slice(0, limit)
    .map((x) => ({ ...x, sameCause: x.score >= 2 }))
}

/** The most recent run of the same pipeline that went green before this one. */
export function lastGreenRun(run: PipelineRun, runs: PipelineRun[]) {
  return runs
    .filter(
      (r) =>
        r.pipelineId === run.pipelineId &&
        r.status === "Succeeded" &&
        r.queuedAt < run.queuedAt
    )
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))[0]
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Coverage of the closest earlier run of the same pipeline that reported
 * tests, preferring the same branch, for a "versus previous" delta.
 */
export function previousCoverage(run: PipelineRun, runs: PipelineRun[]) {
  const earlier = runs
    .filter(
      (r) =>
        r.pipelineId === run.pipelineId &&
        r.tests &&
        r.queuedAt < run.queuedAt &&
        r.number !== run.number
    )
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))
  const base = earlier.find((r) => r.branch === run.branch) ?? earlier[0]
  return base?.tests ? { run: base, pct: base.tests.coveragePct } : undefined
}

/* -------------------------------------------------------------------------- */
/* Changes                                                                     */
/* -------------------------------------------------------------------------- */

export interface ChangedFile {
  path: string
  additions: number
  deletions: number
  status: "added" | "modified" | "deleted"
}

const fileShapes: Record<
  Repository["language"],
  { root: string; ext: string; test: (scope: string, stem: string) => string }
> = {
  Python: {
    root: "src",
    ext: "py",
    test: (scope, stem) => `tests/${scope}/test_${stem}.py`,
  },
  TypeScript: {
    root: "src",
    ext: "ts",
    test: (scope, stem) => `src/${scope}/${stem}.test.ts`,
  },
  Go: {
    root: "internal",
    ext: "go",
    test: (scope, stem) => `internal/${scope}/${stem}_test.go`,
  },
  Kotlin: {
    root: "app/src/main/kotlin",
    ext: "kt",
    test: (scope, stem) => `app/src/test/kotlin/${scope}/${stem}_test.kt`,
  },
  HCL: {
    root: "modules",
    ext: "tf",
    test: (scope) => `modules/${scope}/variables.tf`,
  },
}

const fileStems = [
  "service",
  "handlers",
  "models",
  "client",
  "policy",
  "schema",
  "router",
  "cache",
  "config",
  "utils",
]

/**
 * Diffstat of the run's commit. The data model stores the commit but not its
 * files, so the list is derived from the sha: stable per commit, shaped by
 * the repository language and the conventional-commit scope, and it always
 * includes the files of the tests that failed.
 */
export function changedFiles(
  run: PipelineRun,
  repo: Repository | undefined
): ChangedFile[] {
  const shape = fileShapes[repo?.language ?? "Python"]
  const seed = cicdHash(`files:${run.commit.sha}`)
  const message = run.commit.message
  const type = /^([a-z]+)[(:!]/.exec(message)?.[1] ?? "chore"
  const scope = (/^[a-z]+\(([^)]+)\)/.exec(message)?.[1] ?? "core")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
  const pick = (i: number) =>
    fileStems[(seed + i * 7) % fileStems.length] ?? "service"
  const size = (i: number, max: number) => 1 + ((seed >>> (i * 3)) % max)
  const files: ChangedFile[] = []
  const add = (
    path: string,
    additions: number,
    deletions: number,
    status: ChangedFile["status"] = "modified"
  ) => {
    if (files.some((f) => f.path === path)) return
    files.push({ path, additions, deletions, status })
  }

  if (type === "release") {
    add("CHANGELOG.md", 6 + size(1, 12), 0)
    add("agent.yaml", size(2, 4), size(3, 4))
    if (/prompt|temperature|model/i.test(message))
      add("prompts/system.md", size(4, 9), size(5, 6))
    return files
  }
  if (type === "docs") {
    add(`docs/${scope}.md`, 4 + size(1, 30), size(2, 8))
    add("README.md", size(3, 6), size(4, 3))
    return files
  }
  if (type === "ci" || type === "build") {
    add(".github/workflows/ci.yml", size(1, 14), size(2, 9))
    if (seed % 2) add("Dockerfile", size(3, 6), size(4, 4))
    return files
  }

  const count = 1 + (seed % 3)
  for (let i = 0; i < count; i++)
    add(
      `${shape.root}/${scope}/${pick(i)}.${shape.ext}`,
      size(i, type === "feat" ? 64 : 22),
      type === "feat" ? size(i + 4, 9) - 1 : size(i + 4, 16),
      type === "feat" && i === count - 1 && seed % 4 === 0
        ? "added"
        : "modified"
    )
  for (const t of run.tests?.failedTests ?? [])
    add(t.file, size(6, 18), size(7, 6))
  if (type !== "refactor" || seed % 2)
    add(shape.test(scope, pick(0)), size(8, 40), size(9, 6))
  if (type === "chore" || seed % 5 === 0)
    add(
      repo?.language === "TypeScript"
        ? "pnpm-lock.yaml"
        : repo?.language === "Python"
          ? "uv.lock"
          : repo?.language === "Go"
            ? "go.sum"
            : "CHANGELOG.md",
      size(10, 30),
      size(11, 24)
    )
  return files
}
