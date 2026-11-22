import { describe, expect, it } from "vitest"

import {
  pipelineRuns,
  pipelineStats,
  pipelineYaml,
  pipelines,
  repositories,
} from "@/lib/data/cicd"
import {
  addJob,
  allJobs,
  describeChanges,
  moveBlocked,
  moveJob,
  needCandidates,
  removeJob,
  updateJob,
} from "./record/config-edit"
import { diffLines, tokenizeYamlLine } from "./record/yaml-view"
import { nextPipelineId, reservedPipelineIds } from "./reserved"
import {
  findBottleneck,
  jobInsights,
  ownRuns,
  stageDurations,
} from "./selectors"
import { buildPipeline, pipelineTemplates } from "./templates"

const repo = repositories[0]
const meta = { id: "pl-new-01", ownerId: "u-001", at: "2026-11-05T14:30:00Z" }

describe("pipeline templates", () => {
  it("build a valid graph for every repository", () => {
    for (const template of pipelineTemplates) {
      for (const r of repositories) {
        const built = buildPipeline(
          {
            templateId: template.id,
            repoId: r.id,
            name: "",
            triggers: template.triggers(r),
          },
          r,
          meta
        )
        const seen = new Set<string>()
        for (const job of allJobs(built.stages)) {
          for (const need of job.needs) expect(seen.has(need)).toBe(true)
          expect(seen.has(job.id)).toBe(false)
          seen.add(job.id)
        }
        expect(built.name).toContain("·")
        expect(pipelineYaml(built, [...pipelines, built])).toContain("jobs:")
      }
    }
  })
})

describe("config edits", () => {
  const stages = pipelines.find((p) => p.id === "pl-support-triage-ci")!.stages

  it("only offers earlier jobs as needs", () => {
    const first = allJobs(stages)[0]
    expect(needCandidates(stages, first.id)).toEqual([])
    const last = allJobs(stages).at(-1)!
    expect(needCandidates(stages, last.id).length).toBe(
      allJobs(stages).length - 1
    )
  })

  it("refuses a move that would put a job before what it needs", () => {
    for (const stage of stages) {
      for (const job of stage.jobs) {
        const moved = moveJob(stages, job.id, -1)
        if (moveBlocked(stages, job.id, -1)) expect(moved).toBe(stages)
        const seen = new Set<string>()
        for (const j of allJobs(moved)) {
          for (const need of j.needs) expect(seen.has(need)).toBe(true)
          seen.add(j.id)
        }
      }
    }
  })

  it("adds a job that waits for the previous stage and removes it cleanly", () => {
    const { stages: added, jobId } = addJob(stages, stages[1].id, "scan", repo)
    expect(jobId).toBeDefined()
    const job = allJobs(added).find((j) => j.id === jobId)!
    expect(job.needs.length).toBeGreaterThan(0)
    expect(describeChanges(stages, added).map((c) => c.type)).toEqual(["added"])
    const removed = removeJob(added, jobId!)
    expect(JSON.stringify(removed)).toBe(JSON.stringify(stages))
  })

  it("rewires dependents when a job is removed", () => {
    const target = allJobs(stages).find((j) =>
      allJobs(stages).some((o) => o.needs.includes(j.id))
    )!
    const next = removeJob(stages, target.id)
    const ids = new Set(allJobs(next).map((j) => j.id))
    for (const job of allJobs(next))
      for (const need of job.needs) expect(ids.has(need)).toBe(true)
  })

  it("describes a field change", () => {
    const job = allJobs(stages)[0]
    const next = updateJob(stages, job.id, { timeoutMin: job.timeoutMin + 5 })
    const [change] = describeChanges(stages, next)
    expect(change.type).toBe("changed")
    expect(change.text).toContain("timeout")
  })
})

describe("yaml view", () => {
  it("counts added and removed lines", () => {
    const diff = diffLines("a\nb\nc", "a\nx\nc\nd")
    expect([...diff.added]).toEqual([1, 3])
    expect(diff.removed).toBe(1)
  })

  it("tokenizes keys, strings and expressions", () => {
    const kinds = tokenizeYamlLine('  key: "ci-${{ github.ref }}"').map(
      (t) => t.kind
    )
    expect(kinds).toContain("key")
    expect(kinds).toContain("expr")
    expect(tokenizeYamlLine("# note")[0].kind).toBe("comment")
  })
})

describe("selectors and reserved ids", () => {
  it("hands out reserved ids in order", () => {
    const ids = reservedPipelineIds()
    expect(nextPipelineId([])).toBe(ids[0])
    expect(nextPipelineId([ids[0]])).toBe(ids[1])
    expect(nextPipelineId(ids)).toBeUndefined()
  })

  it("derives insights for every seeded pipeline", () => {
    for (const pipeline of pipelines) {
      const stats = pipelineStats(pipeline, pipelineRuns)
      const rows = stageDurations(pipeline, pipelineRuns)
      expect(rows.length).toBeLessThanOrEqual(14)
      const insights = jobInsights(pipeline, pipelineRuns)
      for (const i of insights) expect(i.failRatePct).toBeLessThanOrEqual(100)
      const b = findBottleneck(
        pipeline,
        pipelineRuns,
        stats.p50DurationSec,
        stats.avgQueueSec
      )
      if (ownRuns(pipeline.id, pipelineRuns).length && stats.p50DurationSec)
        expect(b?.headline).toBeTruthy()
    }
  })
})
