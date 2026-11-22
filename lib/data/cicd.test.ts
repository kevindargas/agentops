import { describe, expect, it, vi } from "vitest"

import { getNavCounts } from "@/config/nav-counts"
import { deployedAgents } from "./agentops"
import * as cicd from "./cicd"
import { configurationItems } from "./cmdb"
import { releases } from "./deployments"
import { evalRuns } from "./evals"
import { changes } from "./itsm"
import { NOW } from "./seed"
import { groups, users } from "./users"

const {
  artifacts,
  cicdDeployments,
  cicdEnvironments,
  cicdFreezeWindows,
  cicdSecrets,
  flakyTests,
  pipelineRuns,
  pipelines,
  policyGates,
  repositories,
  runnerPools,
  runners,
  runJobs,
  slowTests,
  testSuites,
} = cicd

const ids = {
  user: new Set(users.map((u) => u.id)),
  group: new Set(groups.map((g) => g.id)),
  agent: new Set(deployedAgents.map((a) => a.id)),
  ci: new Set(configurationItems.map((c) => c.id)),
  release: new Set(releases.map((r) => r.id)),
  evalRun: new Set(evalRuns.map((r) => r.id)),
  change: new Set(changes.map((c) => c.number)),
  repo: new Set(repositories.map((r) => r.id)),
  pipeline: new Set(pipelines.map((p) => p.id)),
  run: new Set(pipelineRuns.map((r) => r.id)),
  env: new Set(cicdEnvironments.map((e) => e.id)),
  deployment: new Set(cicdDeployments.map((d) => d.id)),
  artifact: new Set(artifacts.map((a) => a.id)),
  pool: new Set(runnerPools.map((p) => p.id)),
  runner: new Set(runners.map((r) => r.id)),
  gate: new Set(policyGates.map((g) => g.id)),
  secret: new Set(cicdSecrets.map((s) => s.id)),
  flaky: new Set(flakyTests.map((t) => t.id)),
}

const has = (set: Set<string>, id: string | undefined, label: string) =>
  expect(id !== undefined && set.has(id), `${label}: ${id}`).toBe(true)

const optional = (set: Set<string>, id: string | undefined, label: string) => {
  if (id !== undefined) has(set, id, label)
}

describe("cicd ids", () => {
  const collections: [string, string, { id: string }[]][] = [
    ["repositories", "repo-", repositories],
    ["pipelines", "pl-", pipelines],
    ["runs", "run-", pipelineRuns],
    ["environments", "env-", cicdEnvironments],
    ["deployments", "dep-", cicdDeployments],
    ["artifacts", "art-", artifacts],
    ["runner pools", "pool-", runnerPools],
    ["runners", "rnr-", runners],
    ["flaky tests", "tst-", flakyTests],
    ["policy gates", "gate-", policyGates],
    ["secrets", "sec-", cicdSecrets],
    ["freeze windows", "frz-", cicdFreezeWindows],
  ]
  for (const [name, prefix, list] of collections)
    it(`${name} have unique ${prefix} ids`, () => {
      expect(list.length).toBeGreaterThan(0)
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
      for (const x of list) expect(x.id.startsWith(prefix), x.id).toBe(true)
    })

  it("has unique suite and slow-test ids", () => {
    expect(new Set(testSuites.map((s) => s.id)).size).toBe(testSuites.length)
    expect(new Set(slowTests.map((s) => s.id)).size).toBe(slowTests.length)
  })
})

describe("cicd referential integrity", () => {
  it("links repositories to users, groups, agents and services", () => {
    for (const r of repositories) {
      has(ids.user, r.ownerId, `${r.id}.ownerId`)
      has(ids.group, r.groupId, `${r.id}.groupId`)
      optional(ids.agent, r.agentId, `${r.id}.agentId`)
      optional(ids.ci, r.serviceId, `${r.id}.serviceId`)
      expect(r.branchProtection.requiredChecks.length).toBeGreaterThan(0)
    }
    expect(repositories.some((r) => r.agentId)).toBe(true)
    expect(repositories.some((r) => r.serviceId)).toBe(true)
    expect(new Set(repositories.map((r) => r.provider)).size).toBe(3)
  })

  it("keeps pipeline definitions internally consistent", () => {
    expect(pipelines.length).toBeGreaterThanOrEqual(12)
    expect(pipelines.length).toBeLessThanOrEqual(16)
    expect(new Set(pipelines.map((p) => p.kind))).toEqual(
      new Set(cicd.pipelineKinds)
    )
    const labels = new Set(runnerPools.map((p) => p.labels[0]))
    for (const p of pipelines) {
      has(ids.repo, p.repoId, `${p.id}.repoId`)
      has(ids.user, p.ownerId, `${p.id}.ownerId`)
      const jobs = cicd.pipelineJobs(p)
      const jobIds = new Set(jobs.map((j) => j.id))
      expect(jobIds.size, `${p.id} job ids`).toBe(jobs.length)
      for (const j of jobs) {
        for (const need of j.needs)
          expect(jobIds.has(need), `${p.id}.${j.id} needs ${need}`).toBe(true)
        optional(ids.env, j.environmentId, `${p.id}.${j.id}.environmentId`)
        expect(labels.has(j.runsOn), `${p.id}.${j.id} runsOn`).toBe(true)
        expect(j.steps.length).toBeGreaterThan(0)
        expect(j.timeoutMin * 60).toBeGreaterThanOrEqual(j.typicalSec)
      }
      for (const t of p.triggers)
        if (t.kind === "upstream")
          has(ids.pipeline, t.pipelineId, `${p.id} upstream`)
      for (const v of p.variables)
        optional(ids.secret, v.secretId, `${p.id}.${v.key}`)
      if (!p.enabled) expect(p.pausedReason).toBeTruthy()
    }
  })

  it("generates YAML that names every stage and job", () => {
    for (const p of pipelines) {
      const yaml = cicd.pipelineYaml(p)
      expect(yaml).toContain(`name: `)
      for (const s of p.stages) {
        expect(yaml, `${p.id} stage ${s.id}`).toContain(`stage: ${s.id}`)
        for (const j of s.jobs) {
          expect(yaml, `${p.id} job ${j.id}`).toContain(`\n  ${j.id}:\n`)
          for (const need of j.needs) expect(yaml).toContain(need)
        }
      }
      expect(cicd.pipelineYaml(p)).toBe(yaml)
    }
  })

  it("links runs to pipelines, people, runners and external records", () => {
    for (const r of pipelineRuns) {
      has(ids.pipeline, r.pipelineId, `${r.id}.pipelineId`)
      expect(cicd.getPipeline(r.pipelineId)!.repoId).toBe(r.repoId)
      optional(ids.user, r.trigger.actorId, `${r.id}.actor`)
      has(ids.user, r.commit.authorId, `${r.id}.author`)
      expect(r.commit.sha).toMatch(/^[0-9a-f]{40}$/)
      optional(ids.run, r.retryOf, `${r.id}.retryOf`)
      optional(ids.run, r.trigger.upstreamRunId, `${r.id}.upstream`)
      optional(ids.release, r.links.releaseId, `${r.id}.releaseId`)
      optional(ids.evalRun, r.links.evalRunId, `${r.id}.evalRunId`)
      optional(ids.change, r.links.changeNumber, `${r.id}.changeNumber`)
      optional(ids.artifact, r.sourceArtifactId, `${r.id}.sourceArtifactId`)
      for (const a of r.artifactIds) has(ids.artifact, a, `${r.id}.artifact`)
      for (const d of r.deploymentIds)
        has(ids.deployment, d, `${r.id}.deployment`)
      if (r.deploymentIds.length)
        expect(r.deploymentIds).toContain(r.deploymentId)
      const jobs = runJobs(r)
      const jobIds = new Set(jobs.map((j) => j.id))
      for (const j of jobs) {
        optional(ids.runner, j.runnerId, `${r.id}.${j.id}.runnerId`)
        optional(ids.env, j.environmentId, `${r.id}.${j.id}.environmentId`)
        for (const need of j.needs) expect(jobIds.has(need)).toBe(true)
        for (const a of j.approvals)
          has(ids.user, a.userId, `${r.id}.${j.id}.approval`)
      }
      if (r.failure) {
        const job = jobs.find((j) => j.id === r.failure!.jobId)
        expect(job, `${r.id} failure job`).toBeDefined()
        expect(
          job!.steps.some((s) => s.id === r.failure!.stepId),
          `${r.id} failure step`
        ).toBe(true)
        optional(ids.gate, r.failure.gateId, `${r.id}.failure.gateId`)
      }
      for (const t of r.tests?.failedTests ?? [])
        optional(ids.flaky, t.flakyTestId, `${r.id} failed test`)
    }
    expect(pipelineRuns.some((r) => r.links.releaseId)).toBe(true)
    expect(pipelineRuns.some((r) => r.links.evalRunId)).toBe(true)
    expect(pipelineRuns.some((r) => r.links.changeNumber)).toBe(true)
    expect(pipelineRuns.some((r) => r.retryOf)).toBe(true)
  })

  it("links environments, deployments and artifacts", () => {
    for (const e of cicdEnvironments) {
      optional(ids.deployment, e.currentDeploymentId, `${e.id}.current`)
      for (const p of e.promotesTo) has(ids.env, p, `${e.id}.promotesTo`)
      for (const g of e.protection.approverGroupIds)
        has(ids.group, g, `${e.id}.approverGroup`)
      has(ids.group, e.ownerGroupId, `${e.id}.ownerGroupId`)
      optional(ids.ci, e.clusterId, `${e.id}.clusterId`)
      if (e.lock) has(ids.user, e.lock.lockedById, `${e.id}.lock`)
    }
    for (const d of cicdDeployments) {
      has(ids.env, d.envId, `${d.id}.envId`)
      has(ids.repo, d.repoId, `${d.id}.repoId`)
      has(ids.artifact, d.artifactId, `${d.id}.artifactId`)
      has(ids.user, d.deployedById, `${d.id}.deployedById`)
      optional(ids.run, d.runId, `${d.id}.runId`)
      optional(ids.pipeline, d.pipelineId, `${d.id}.pipelineId`)
      optional(ids.deployment, d.rollbackOf, `${d.id}.rollbackOf`)
      optional(ids.change, d.changeNumber, `${d.id}.changeNumber`)
      optional(ids.release, d.releaseId, `${d.id}.releaseId`)
      for (const a of d.approvals) has(ids.user, a.userId, `${d.id}.approval`)
      const artifact = cicd.getArtifact(d.artifactId)!
      expect(artifact.repoId).toBe(d.repoId)
      expect(artifact.version).toBe(d.version)
      if (d.runId && d.jobId)
        expect(
          cicd.getRunJob(cicd.getPipelineRun(d.runId)!, d.jobId),
          `${d.id}.jobId`
        ).toBeDefined()
      expect(d.commitsIncluded).toBeGreaterThanOrEqual(1)
    }
    for (const a of artifacts) {
      has(ids.repo, a.repoId, `${a.id}.repoId`)
      has(ids.run, a.runId, `${a.id}.runId`)
      has(ids.pipeline, a.pipelineId, `${a.id}.pipelineId`)
      for (const e of a.deployedEnvIds) has(ids.env, e, `${a.id}.deployedEnv`)
      expect(a.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
      expect(cicd.getPipelineRun(a.runId)!.artifactIds).toContain(a.id)
      for (const v of a.vulnerabilities) expect(v.id).toMatch(/^CVE-\d{4}-\d+$/)
      expect(
        a.sbom.licenses.reduce((s, l) => s + l.count, 0),
        `${a.id} sbom licenses`
      ).toBe(a.sbom.components)
    }
    expect(new Set(artifacts.map((a) => a.type))).toEqual(
      new Set([
        "Container image",
        "npm package",
        "Python wheel",
        "Helm chart",
        "Model bundle",
      ])
    )
  })

  it("links runners, tests and controls", () => {
    for (const r of runners) has(ids.pool, r.poolId, `${r.id}.poolId`)
    for (const s of testSuites) {
      has(ids.repo, s.repoId, `${s.id}.repoId`)
      has(ids.pipeline, s.pipelineId, `${s.id}.pipelineId`)
      expect(s.durationTrendSec).toHaveLength(30)
      expect(s.passRateTrend).toHaveLength(30)
    }
    for (const t of flakyTests) {
      has(ids.repo, t.repoId, `${t.id}.repoId`)
      has(ids.pipeline, t.pipelineId, `${t.id}.pipelineId`)
      has(ids.user, t.ownerId, `${t.id}.ownerId`)
      expect(t.outcomes).toHaveLength(30)
      for (const runId of t.affectedRunIds) {
        has(ids.run, runId, `${t.id}.affectedRun`)
        expect(cicd.getPipelineRun(runId)!.pipelineId).toBe(t.pipelineId)
      }
    }
    for (const t of slowTests) has(ids.repo, t.repoId, `${t.id}.repoId`)
    for (const g of policyGates) {
      has(ids.user, g.ownerId, `${g.id}.ownerId`)
      for (const e of g.recentEvaluations) has(ids.run, e.runId, `${g.id} eval`)
      for (const x of g.exemptions) {
        has(ids.user, x.grantedById, `${g.id}.${x.id}`)
        expect(
          ids.repo.has(x.targetId) || ids.pipeline.has(x.targetId),
          `${g.id}.${x.id}.targetId`
        ).toBe(true)
      }
    }
    for (const s of cicdSecrets) {
      has(ids.user, s.rotatedById, `${s.id}.rotatedById`)
      for (const p of s.usedByPipelineIds) has(ids.pipeline, p, `${s.id} use`)
      if (s.scope === "Repository") has(ids.repo, s.scopeTargetId, s.id)
      if (s.scope === "Environment") has(ids.env, s.scopeTargetId, s.id)
      if (s.scope === "Organization") expect(s.scopeTargetId).toBeUndefined()
      expect(s.masked).toBe(s.kind === "secret")
      if (s.kind === "secret") expect(s.value).toBeUndefined()
    }
    for (const f of cicdFreezeWindows) {
      has(ids.user, f.createdById, `${f.id}.createdById`)
      for (const e of f.envIds) has(ids.env, e, `${f.id}.env`)
      expect(f.start < f.end).toBe(true)
      for (const x of f.exceptions) {
        has(ids.user, x.approvedById, `${f.id}.${x.id}`)
        optional(ids.change, x.changeNumber, `${f.id}.${x.id}.change`)
        optional(ids.pipeline, x.pipelineId, `${f.id}.${x.id}.pipeline`)
      }
    }
  })
})

describe("cicd invariants", () => {
  it("seeds 250 to 400 runs over 30 days, newest first, none in the future", () => {
    expect(pipelineRuns.length).toBeGreaterThanOrEqual(250)
    expect(pipelineRuns.length).toBeLessThanOrEqual(400)
    for (let i = 1; i < pipelineRuns.length; i++)
      expect(pipelineRuns[i - 1].queuedAt >= pipelineRuns[i].queuedAt).toBe(
        true
      )
    const oldest = NOW.getTime() - cicd.CICD_HISTORY_DAYS * 86_400_000
    for (const r of pipelineRuns) {
      const queued = new Date(r.queuedAt).getTime()
      expect(queued).toBeLessThanOrEqual(NOW.getTime())
      expect(queued).toBeGreaterThanOrEqual(oldest)
      if (r.finishedAt)
        expect(new Date(r.finishedAt).getTime()).toBeLessThanOrEqual(
          NOW.getTime()
        )
    }
    const last7 = pipelineRuns.filter(
      (r) => new Date(r.queuedAt).getTime() > NOW.getTime() - 7 * 86_400_000
    ).length
    const first7 = pipelineRuns.filter(
      (r) => new Date(r.queuedAt).getTime() < oldest + 7 * 86_400_000
    ).length
    expect(last7, "history is denser recently").toBeGreaterThan(first7)
  })

  it("has runs in every status, with a handful in flight at NOW", () => {
    const counts = cicd.runStatusCounts()
    for (const status of cicd.pipelineRunStatuses)
      expect(counts[status], status).toBeGreaterThan(0)
    expect(counts.Running).toBeGreaterThanOrEqual(3)
    expect(counts.Queued).toBeGreaterThanOrEqual(1)
    expect(counts["Waiting approval"]).toBeGreaterThanOrEqual(2)
    expect(cicd.activeRuns().length).toBe(
      counts.Running + counts.Queued + counts["Waiting approval"]
    )
    const categories = new Set(
      pipelineRuns.flatMap((r) => (r.failure ? [r.failure.category] : []))
    )
    expect(categories).toEqual(new Set(cicd.failureCategories))
  })

  it("keeps run, stage, job and step states coherent", () => {
    for (const r of pipelineRuns) {
      const jobs = runJobs(r)
      const active = cicd.isRunActive(r)
      expect(!!r.finishedAt, `${r.id} finishedAt`).toBe(!active)
      if (r.status !== "Queued") expect(r.startedAt, r.id).toBeDefined()
      if (r.startedAt && r.finishedAt)
        expect(
          Math.abs(
            new Date(r.finishedAt).getTime() -
              new Date(r.startedAt).getTime() -
              r.durationSec * 1000
          )
        ).toBeLessThan(1500)
      if (r.status === "Failed") expect(r.failure, r.id).toBeDefined()
      if (r.status === "Succeeded") {
        expect(r.failure, r.id).toBeUndefined()
        for (const j of jobs)
          expect(["Succeeded", "Skipped"], `${r.id}.${j.id}`).toContain(
            j.status
          )
      }
      if (r.status === "Running")
        expect(
          jobs.some((j) => j.status === "Running" || j.status === "Queued"),
          r.id
        ).toBe(true)
      if (r.status === "Waiting approval")
        expect(
          jobs.some((j) => j.manual && j.status === "Waiting approval"),
          r.id
        ).toBe(true)
      for (const j of jobs) {
        expect(j.elapsedSec).toBeLessThanOrEqual(j.durationSec + 1e-6)
        if (j.status === "Succeeded" && !j.manual) {
          expect(j.runnerId, `${r.id}.${j.id} runner`).toBeDefined()
          for (const s of j.steps)
            expect(s.status, `${r.id}.${j.id}.${s.id}`).toBe("Succeeded")
        }
        if (j.status === "Failed" && !j.manual)
          expect(
            j.steps.filter((s) => s.status === "Failed"),
            `${r.id}.${j.id}`
          ).toHaveLength(1)
        if (j.status === "Running")
          expect(
            j.steps.filter((s) => s.status === "Running").length,
            `${r.id}.${j.id}`
          ).toBeLessThanOrEqual(1)
      }
      if (r.tests) {
        expect(r.tests.failed).toBe(r.tests.failedTests.length)
        expect(r.tests.coveragePct).toBeGreaterThan(50)
      }
    }
  })

  it("makes every environment's current deployment its latest Succeeded one", () => {
    for (const e of cicdEnvironments) {
      const succeeded = cicdDeployments
        .filter((d) => d.envId === e.id && d.status === "Succeeded")
        .sort((a, b) =>
          cicd.deploymentTime(b).localeCompare(cicd.deploymentTime(a))
        )
      expect(e.currentDeploymentId, e.id).toBe(succeeded[0]?.id)
      expect(cicd.currentDeploymentFor(e.id)?.id).toBe(e.currentDeploymentId)
    }
    for (const a of artifacts)
      for (const envId of a.deployedEnvIds)
        expect(
          cicd
            .currentDeploymentsByRepo(envId)
            .some((d) => d.artifactId === a.id),
          `${a.id} in ${envId}`
        ).toBe(true)
    expect(
      new Set(cicdDeployments.map((d) => d.status)),
      "deployment statuses"
    ).toEqual(
      new Set([
        "In progress",
        "Succeeded",
        "Failed",
        "Rolled back",
        "Waiting approval",
        "Canceled",
      ])
    )
    const rollback = cicdDeployments.find((d) => d.rollbackOf)!
    expect(cicd.getCicdDeployment(rollback.rollbackOf)!.status).toBe(
      "Rolled back"
    )
    expect(cicdEnvironments.filter((e) => e.lock)).toHaveLength(1)
  })

  it("marks a runner Busy exactly when a seeded Running job holds it", () => {
    const running = pipelineRuns.flatMap((r) =>
      runJobs(r)
        .filter((j) => j.status === "Running")
        .map((j) => ({ runId: r.id, jobId: j.id, runnerId: j.runnerId }))
    )
    expect(running.length).toBeGreaterThan(0)
    expect(new Set(running.map((j) => j.runnerId)).size).toBe(running.length)
    const busy = runners.filter((r) => r.status === "Busy")
    expect(busy).toHaveLength(running.length)
    for (const r of busy) {
      const job = running.find((j) => j.runnerId === r.id)
      expect(job, r.id).toBeDefined()
      expect(r.currentRunId).toBe(job!.runId)
      expect(r.currentJobId).toBe(job!.jobId)
      expect(cicd.getPipelineRun(r.currentRunId)!.status).toBe("Running")
    }
    for (const r of runners.filter((x) => x.status !== "Busy")) {
      expect(r.currentRunId).toBeUndefined()
      expect(r.currentJobId).toBeUndefined()
    }
    for (const status of [
      "Idle",
      "Busy",
      "Offline",
      "Draining",
      "Provisioning",
    ] as const)
      expect(
        runners.some((r) => r.status === status),
        status
      ).toBe(true)
    for (const p of runnerPools) {
      expect(p.series24h).toHaveLength(24)
      expect(cicd.runnersForPool(p.id).length).toBeGreaterThan(0)
    }
    expect(cicd.runnerHeatmap()).toHaveLength(7 * 24)
  })

  it("is deterministic across module evaluations", async () => {
    const snapshot = () =>
      JSON.stringify({
        runs: cicd.pipelineRuns,
        artifacts: cicd.artifacts,
        deployments: cicd.cicdDeployments,
        environments: cicd.cicdEnvironments,
        runners: cicd.runners,
        pools: cicd.runnerPools,
        flaky: cicd.flakyTests,
        gates: cicd.policyGates,
      })
    const first = snapshot()
    vi.resetModules()
    const again = await import("./cicd")
    expect(again.pipelineRuns).not.toBe(cicd.pipelineRuns)
    expect(
      JSON.stringify({
        runs: again.pipelineRuns,
        artifacts: again.artifacts,
        deployments: again.cicdDeployments,
        environments: again.cicdEnvironments,
        runners: again.runners,
        pools: again.runnerPools,
        flaky: again.flakyTests,
        gates: again.policyGates,
      })
    ).toBe(first)
  })
})

describe("cicd selectors", () => {
  it("derives pipeline stats from the runs it is given", () => {
    for (const p of pipelines) {
      const own = cicd.runsForPipeline(p.id)
      const stats = cicd.pipelineStats(p)
      expect(stats.runs30d).toBe(own.length)
      expect(stats.lastRun?.id).toBe(own[0]?.id)
      expect(stats.trend).toHaveLength(Math.min(20, own.length))
      const done = own.filter(
        (r) => r.status === "Succeeded" || r.status === "Failed"
      )
      if (done.length)
        expect(stats.successRate30d).toBeCloseTo(
          (done.filter((r) => r.status === "Succeeded").length / done.length) *
            100,
          0
        )
      expect(stats.p95DurationSec).toBeGreaterThanOrEqual(stats.p50DurationSec)
      expect(cicd.pipelineStats(p, []).health).toBe(
        p.enabled ? "No runs" : "Paused"
      )
    }
    expect(
      cicd.pipelineStats(cicd.getPipeline("pl-platform-drift")!).health
    ).toBe("Paused")
  })

  it("recounts after a mutation", () => {
    const before = cicd.pendingCicdApprovalCount()
    expect(before).toBe(
      pipelineRuns.filter((r) => r.status === "Waiting approval").length
    )
    expect(getNavCounts().cicdApprovals).toBe(before)
    const mutated = pipelineRuns.map((r) =>
      r.status === "Waiting approval"
        ? { ...r, status: "Succeeded" as const }
        : r
    )
    expect(cicd.pendingCicdApprovalCount(mutated)).toBe(0)
    expect(cicd.runStatusCounts(mutated)["Waiting approval"]).toBe(0)
  })

  it("builds daily series that add up to the runs", () => {
    const daily = cicd.runOutcomeDaily()
    expect(daily).toHaveLength(cicd.CICD_HISTORY_DAYS)
    const total = daily.reduce((s, d) => s + d.total, 0)
    const firstDay = daily[0].date
    expect(total).toBe(
      pipelineRuns.filter((r) => r.queuedAt.slice(0, 10) >= firstDay).length
    )
    expect(cicd.durationTrendDaily()).toHaveLength(cicd.CICD_HISTORY_DAYS)
    expect(cicd.queueTrendDaily()).toHaveLength(cicd.CICD_HISTORY_DAYS)
    const breakdown = cicd.failureBreakdown()
    expect(breakdown.reduce((s, b) => s + b.count, 0)).toBe(
      pipelineRuns.filter((r) => r.status === "Failed").length
    )
    const minutes = cicd.buildMinutesDaily()
    expect(minutes.reduce((s, d) => s + d.minutes, 0)).toBeGreaterThan(0)
    expect(cicd.buildMinutesByPool()).toHaveLength(runnerPools.length)
    expect(cicd.costByPipeline()[0].cost).toBeGreaterThan(0)
  })

  it("derives the four DORA keys with a tier and a previous-period comparison", () => {
    const { metrics, daily } = cicd.doraMetrics()
    expect(daily).toHaveLength(cicd.DORA_DAYS)
    expect(daily.filter((d) => d.derived)).toHaveLength(cicd.CICD_HISTORY_DAYS)
    expect(metrics.map((m) => m.key)).toEqual([
      "deploymentFrequency",
      "leadTime",
      "changeFailureRate",
      "timeToRestore",
    ])
    for (const m of metrics) {
      expect(cicd.doraTierOrder).toContain(m.tier)
      expect(m.series).toHaveLength(cicd.DORA_DAYS)
      expect(m.value).toBeGreaterThan(0)
      expect(m.comparison.current).toBe(m.value)
      expect(m.comparison.previous).toBeGreaterThan(0)
    }
    const production = new Set(
      cicdEnvironments.filter((e) => e.tier === "production").map((e) => e.id)
    )
    const firstDay = daily[cicd.DORA_DAYS - cicd.CICD_HISTORY_DAYS].date
    const expected = cicdDeployments.filter(
      (d) =>
        production.has(d.envId) &&
        ["Succeeded", "Failed", "Rolled back"].includes(d.status) &&
        cicd.deploymentTime(d).slice(0, 10) >= firstDay
    ).length
    expect(
      daily.filter((d) => d.derived).reduce((s, d) => s + d.deployments, 0)
    ).toBe(expected)
    // Without deployments the derived window is empty.
    const empty = cicd.doraDaily([], [], [], cicdEnvironments)
    expect(
      empty.filter((d) => d.derived).reduce((s, d) => s + d.deployments, 0)
    ).toBe(0)
  })

  it("agrees between stored gate figures and the gate selectors", () => {
    for (const g of policyGates) {
      const stats = cicd.gateStats(g)
      expect(g.passRate30d).toBe(stats.passRatePct)
      expect(g.blockedRuns30d).toBe(stats.blocked)
      expect(g.blockedRuns30d).toBe(
        pipelineRuns.filter((r) => r.failure?.gateId === g.id).length
      )
      expect(g.recentEvaluations).toEqual(
        cicd.gateEvaluations(g, pipelineRuns, 12)
      )
    }
    expect(policyGates.some((g) => g.blockedRuns30d > 0)).toBe(true)
    expect(
      cicd.getPolicyGate("gate-freeze-window")!.blockedRuns30d
    ).toBeGreaterThan(0)
    expect(new Set(policyGates.map((g) => g.category))).toEqual(
      new Set(cicd.gateCategories)
    )
  })

  it("scores compliance posture and reacts to its inputs", () => {
    const posture = cicd.compliancePosture()
    expect(posture.score).toBeGreaterThan(40)
    expect(posture.score).toBeLessThan(100)
    for (const c of posture.checks)
      expect(c.passed).toBeLessThanOrEqual(c.total)
    const hardened = cicd.compliancePosture({
      repositories: repositories.map((r) => ({
        ...r,
        branchProtection: {
          ...r.branchProtection,
          signedCommits: true,
          enforceAdmins: true,
        },
      })),
    })
    expect(hardened.score).toBeGreaterThan(posture.score)
  })

  it("classifies secrets and freeze windows against the clock", () => {
    const health = new Set(cicdSecrets.map((s) => cicd.secretHealth(s)))
    expect(health).toEqual(new Set(["Valid", "Expiring", "Expired", "Stale"]))
    expect(cicd.secretsNeedingAttention().length).toBeGreaterThan(0)
    const statuses = cicdFreezeWindows.map((f) => cicd.freezeStatus(f))
    expect(new Set(statuses)).toEqual(new Set(["Active", "Upcoming", "Ended"]))
    const active = cicd.activeFreezeFor("env-svc-prod")!
    expect(active.id).toBe("frz-quarter-close")
    expect(cicd.activeFreezeFor("env-agents-prod-us")).toBeUndefined()
    expect(
      cicd.hasFreezeException(active, { changeNumber: "CHG0031118" })
    ).toBe(true)
    expect(
      cicd.hasFreezeException(active, { changeNumber: "CHG0031117" })
    ).toBe(false)
  })

  it("reads coverage and test totals off the runs", () => {
    const trends = cicd.coverageTrends()
    expect(trends.length).toBe(cicd.testProfiles.length)
    for (const t of trends) {
      expect(t.points).toHaveLength(30)
      expect(t.currentPct).toBe(t.points[29].pct)
    }
    expect(trends.some((t) => t.currentPct < t.thresholdPct)).toBe(true)
    expect(cicd.coverageTrend("repo-platform-infra")).toBeNull()
    const totals = cicd.testTotals(pipelineRuns, 30)
    expect(totals.runsWithTests).toBe(
      pipelineRuns.filter((r) => r.tests).length
    )
    expect(totals.failedRuns).toBe(
      pipelineRuns.filter((r) => r.tests && r.tests.failed > 0).length
    )
    expect(cicd.mostFailingTests().length).toBeGreaterThan(0)
    const summary = cicd.flakyTestSummary()
    expect(summary.total).toBe(flakyTests.length)
    expect(summary.quarantined).toBe(
      flakyTests.filter((t) => t.quarantined).length
    )
    expect(flakyTests.some((t) => t.affectedRunIds.length > 0)).toBe(true)
  })
})

describe("cicd job logs", () => {
  const failed = pipelineRuns.find(
    (r) => r.status === "Failed" && r.failure?.category === "Test failure"
  )!
  const running = pipelineRuns.find((r) => r.status === "Running")!

  it("groups lines by step with continuous numbering", () => {
    const run = pipelineRuns.find((r) => r.status === "Succeeded")!
    for (const job of runJobs(run).filter((j) => j.status === "Succeeded")) {
      const log = cicd.getJobLog(run, job.id)
      expect(log.map((s) => s.stepId)).toEqual(job.steps.map((s) => s.id))
      const lines = cicd.flattenJobLog(log)
      expect(lines.length).toBeGreaterThan(job.manual ? 0 : 8)
      lines.forEach((l, i) => expect(l.n).toBe(i + 1))
      for (let i = 1; i < lines.length; i++)
        expect(lines[i].offsetMs).toBeGreaterThanOrEqual(lines[i - 1].offsetMs)
      expect(lines.some((l) => l.level === "error")).toBe(false)
      expect(cicd.getJobLog(run, job.id)).toEqual(log)
    }
    expect(cicd.getJobLog(run, "no-such-job")).toEqual([])
  })

  it("puts the error, the failing test and the exit code at the failing step", () => {
    const failure = failed.failure!
    const log = cicd.getJobLog(failed, failure.jobId)
    const step = log.find((s) => s.stepId === failure.stepId)!
    expect(step.status).toBe("Failed")
    const errors = step.lines.filter((l) => l.level === "error")
    expect(errors.length).toBeGreaterThan(1)
    expect(errors.some((l) => l.text.includes(failure.testName!))).toBe(true)
    expect(errors[errors.length - 1].text).toContain(
      `exit code ${failure.exitCode}`
    )
    // Steps after the failure never ran, apart from cleanup.
    const after = log.slice(log.indexOf(step) + 1)
    for (const s of after)
      if (s.stepId !== "cleanup") expect(s.lines).toHaveLength(0)
    expect(cicd.jobLogText(failed, failure.jobId)).toContain("##[group]")
  })

  it("shows a running job's log only up to its progress", () => {
    const job = runJobs(running).find((j) => j.status === "Running")!
    const partial = cicd.flattenJobLog(cicd.getJobLog(running, job.id))
    const settled = cicd.settleRun(running)
    const full = cicd.flattenJobLog(cicd.getJobLog(settled, job.id))
    expect(partial.length).toBeGreaterThan(0)
    expect(partial.length).toBeLessThan(full.length)
    for (const l of partial)
      expect(l.offsetMs).toBeLessThanOrEqual(job.elapsedSec * 1000)
    expect(full.slice(0, partial.length).map((l) => l.text)).toEqual(
      partial.map((l) => l.text)
    )
  })
})
