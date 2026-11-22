import type {
  JobKind,
  PipelineJobDef,
  PipelineStageDef,
  Repository,
} from "@/lib/data/cicd"
import { jobKindDefaults, makeJob } from "../templates"

/**
 * Pure edits of a pipeline's stage list for the visual editor. Every function
 * returns a new list; ordering rules keep the definition a valid graph: a job
 * may only need jobs that come before it (earlier stage, or earlier in its
 * own stage).
 */

export const MAX_JOBS_PER_STAGE = 6

/** Job kinds the visual editor can add without further setup. */
export const addableKinds: JobKind[] = [
  "lint",
  "test",
  "integration",
  "build",
  "scan",
  "eval",
  "package",
  "smoke",
  "notify",
  "approval",
]

export const allJobs = (stages: PipelineStageDef[]) =>
  stages.flatMap((s) => s.jobs)

export function locate(stages: PipelineStageDef[], jobId: string) {
  for (let s = 0; s < stages.length; s++) {
    const j = stages[s].jobs.findIndex((job) => job.id === jobId)
    if (j >= 0) return { stageIndex: s, jobIndex: j, job: stages[s].jobs[j] }
  }
  return undefined
}

/** Jobs that may appear in `needs` of `jobId`: everything defined before it. */
export function needCandidates(stages: PipelineStageDef[], jobId: string) {
  const at = locate(stages, jobId)
  if (!at) return []
  return [
    ...stages.slice(0, at.stageIndex).flatMap((s) => s.jobs),
    ...stages[at.stageIndex].jobs.slice(0, at.jobIndex),
  ]
}

export function updateJob(
  stages: PipelineStageDef[],
  jobId: string,
  patch: Partial<PipelineJobDef>
): PipelineStageDef[] {
  return stages.map((s) => ({
    ...s,
    jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, ...patch } : j)),
  }))
}

/** Why a job cannot move, or undefined when it can. */
export function moveBlocked(
  stages: PipelineStageDef[],
  jobId: string,
  direction: -1 | 1
): string | undefined {
  const at = locate(stages, jobId)
  if (!at) return "Unknown job"
  const jobs = stages[at.stageIndex].jobs
  const other = jobs[at.jobIndex + direction]
  if (!other)
    return direction < 0
      ? "Already first in its stage"
      : "Already last in its stage"
  if (direction < 0 && at.job.needs.includes(other.id))
    return `Needs ${other.name}, which must come first`
  if (direction > 0 && other.needs.includes(at.job.id))
    return `${other.name} needs this job, so it must come first`
  return undefined
}

export function moveJob(
  stages: PipelineStageDef[],
  jobId: string,
  direction: -1 | 1
): PipelineStageDef[] {
  if (moveBlocked(stages, jobId, direction)) return stages
  const at = locate(stages, jobId)!
  return stages.map((s, i) => {
    if (i !== at.stageIndex) return s
    const jobs = [...s.jobs]
    const to = at.jobIndex + direction
    ;[jobs[at.jobIndex], jobs[to]] = [jobs[to], jobs[at.jobIndex]]
    return { ...s, jobs }
  })
}

/** Why a job cannot be removed, or undefined when it can. */
export function removeBlocked(stages: PipelineStageDef[]) {
  return allJobs(stages).length <= 1
    ? "A pipeline needs at least one job"
    : undefined
}

/**
 * Remove a job. Jobs that needed it inherit what it needed, so the graph
 * stays connected; a stage left empty is dropped.
 */
export function removeJob(
  stages: PipelineStageDef[],
  jobId: string
): PipelineStageDef[] {
  const at = locate(stages, jobId)
  if (!at || removeBlocked(stages)) return stages
  return stages
    .map((s) => ({
      ...s,
      jobs: s.jobs
        .filter((j) => j.id !== jobId)
        .map((j) =>
          j.needs.includes(jobId)
            ? {
                ...j,
                needs: [
                  ...new Set([
                    ...j.needs.filter((n) => n !== jobId),
                    ...at.job.needs,
                  ]),
                ],
              }
            : j
        ),
    }))
    .filter((s) => s.jobs.length > 0)
}

export function addBlocked(stage: PipelineStageDef) {
  return stage.jobs.length >= MAX_JOBS_PER_STAGE
    ? `A stage holds at most ${MAX_JOBS_PER_STAGE} jobs`
    : undefined
}

/**
 * Append a job of `kind` to a stage. It waits for the leaf jobs of the
 * previous stage, which is what "next stage" means in the graph.
 */
export function addJob(
  stages: PipelineStageDef[],
  stageId: string,
  kind: JobKind,
  repo: Repository
): { stages: PipelineStageDef[]; jobId?: string } {
  const index = stages.findIndex((s) => s.id === stageId)
  if (index < 0 || addBlocked(stages[index])) return { stages }
  const taken = new Set(allJobs(stages).map((j) => j.id))
  const base = kind === "approval" ? "approve" : kind
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  const previous = stages[index - 1]?.jobs ?? []
  const leaves = previous.filter(
    (j) => !previous.some((other) => other.needs.includes(j.id))
  )
  const defaults = jobKindDefaults[kind]
  const job = makeJob(repo, id, defaults.name, kind, {
    sec: defaults.sec,
    needs: leaves.map((j) => j.id),
    manual: kind === "approval" ? true : undefined,
    timeoutMin: kind === "approval" ? 1440 : undefined,
  })
  return {
    jobId: id,
    stages: stages.map((s, i) =>
      i === index ? { ...s, jobs: [...s.jobs, job] } : s
    ),
  }
}

export interface ConfigChange {
  type: "added" | "removed" | "changed" | "moved"
  jobId: string
  text: string
}

const yes = (v: boolean | undefined) => (v ? "on" : "off")

/** Human-readable difference between the saved stages and a draft. */
export function describeChanges(
  saved: PipelineStageDef[],
  draft: PipelineStageDef[]
): ConfigChange[] {
  const out: ConfigChange[] = []
  const before = new Map(allJobs(saved).map((j) => [j.id, j]))
  const after = new Map(allJobs(draft).map((j) => [j.id, j]))
  const stageOf = (stages: PipelineStageDef[], id: string) =>
    stages.find((s) => s.jobs.some((j) => j.id === id))?.name ?? ""

  for (const [id, job] of after) {
    if (!before.has(id))
      out.push({
        type: "added",
        jobId: id,
        text: `Added ${job.name} to ${stageOf(draft, id)}`,
      })
  }
  for (const [id, job] of before) {
    if (!after.has(id))
      out.push({
        type: "removed",
        jobId: id,
        text: `Removed ${job.name} from ${stageOf(saved, id)}`,
      })
  }
  for (const [id, next] of after) {
    const prev = before.get(id)
    if (!prev) continue
    const parts: string[] = []
    if (prev.name !== next.name) parts.push(`renamed from ${prev.name}`)
    if (prev.runsOn !== next.runsOn)
      parts.push(`runner ${prev.runsOn} to ${next.runsOn}`)
    if (prev.timeoutMin !== next.timeoutMin)
      parts.push(`timeout ${prev.timeoutMin} to ${next.timeoutMin} min`)
    if (Boolean(prev.manual) !== Boolean(next.manual))
      parts.push(`manual gate ${yes(next.manual)}`)
    if (Boolean(prev.allowFailure) !== Boolean(next.allowFailure))
      parts.push(`allow failure ${yes(next.allowFailure)}`)
    if (Boolean(prev.defaultBranchOnly) !== Boolean(next.defaultBranchOnly))
      parts.push(`default branch only ${yes(next.defaultBranchOnly)}`)
    if ([...prev.needs].sort().join() !== [...next.needs].sort().join())
      parts.push(
        `needs ${next.needs.length ? next.needs.join(", ") : "nothing"}`
      )
    if (parts.length)
      out.push({
        type: "changed",
        jobId: id,
        text: `${next.name}: ${parts.join(", ")}`,
      })
  }
  for (const stage of draft) {
    const prev = saved.find((s) => s.id === stage.id)
    if (!prev) continue
    const common = (list: PipelineJobDef[], other: PipelineJobDef[]) =>
      list.filter((j) => other.some((o) => o.id === j.id)).map((j) => j.id)
    if (
      common(prev.jobs, stage.jobs).join() !==
      common(stage.jobs, prev.jobs).join()
    )
      out.push({
        type: "moved",
        jobId: stage.jobs[0]?.id ?? stage.id,
        text: `Reordered jobs in ${stage.name}`,
      })
  }
  return out
}

/** Things worth a second look before saving; they do not block the save. */
export function configWarnings(draft: PipelineStageDef[]): string[] {
  const out: string[] = []
  for (const job of allJobs(draft)) {
    if (
      !job.manual &&
      job.typicalSec > 0 &&
      job.timeoutMin * 60 < job.typicalSec * 1.2
    )
      out.push(
        `${job.name} usually takes ${Math.round(job.typicalSec / 60)} min; a ${job.timeoutMin} min timeout will cancel it.`
      )
    if (job.manual && job.kind !== "approval")
      out.push(`${job.name} now waits for a manual approval before it runs.`)
  }
  return out
}
