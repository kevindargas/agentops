import {
  CICD_HISTORY_DAYS,
  cicdDayKeys,
  cicdDayLabel,
  getPipeline,
  getRepository,
  runJobs,
  testProfiles,
  testSuites,
  type CoverageTrend,
  type FlakyTest,
  type PipelineRun,
  type TestOutcome,
  type TestSuite,
} from "@/lib/data/cicd"
import { DAY_MS } from "../kit/format"
import { NOW } from "@/lib/data/seed"

/**
 * Selectors for Test Insights. They take the live lists (`runStore.use()`,
 * `flakyTestStore.use()`) so quarantining a test or finishing a run moves the
 * stat cards, the burden strip and the tables together.
 */

/** Suites named `unit` run in the test job; integration and e2e in their own. */
const jobKindForSuite = (suite: string) =>
  suite === "unit" ? "test" : "integration"

/**
 * Seconds a flaky test cost one run: the job that had to be retried. Falls
 * back to the run's whole test time when the job cannot be matched.
 */
export function lostSecondsInRun(test: FlakyTest, run: PipelineRun) {
  const kind = jobKindForSuite(test.suite)
  const jobs = runJobs(run).filter((j) => j.kind === kind)
  if (jobs.length === 0) return run.tests?.durationSec ?? 0
  return Math.round(jobs.reduce((s, j) => s + j.durationSec, 0) / jobs.length)
}

/**
 * Time lost to one flaky test: one retried job per affected run. A
 * quarantined test no longer forces a retry, so it stops accruing.
 */
export function timeLostSec(test: FlakyTest, runs: PipelineRun[]) {
  if (test.quarantined) return 0
  const byId = new Map(runs.map((r) => [r.id, r]))
  return test.affectedRunIds.reduce((s, id) => {
    const run = byId.get(id)
    return run ? s + lostSecondsInRun(test, run) : s
  }, 0)
}

export function flakeBurden(tests: FlakyTest[], runs: PipelineRun[]) {
  const perTest = tests.map((t) => ({ test: t, sec: timeLostSec(t, runs) }))
  const byPipeline = new Map<string, { sec: number; tests: number }>()
  for (const { test, sec } of perTest) {
    if (test.quarantined) continue
    const row = byPipeline.get(test.pipelineId) ?? { sec: 0, tests: 0 }
    row.sec += sec
    row.tests++
    byPipeline.set(test.pipelineId, row)
  }
  return {
    totalSec: perTest.reduce((s, r) => s + r.sec, 0),
    retries: tests
      .filter((t) => !t.quarantined)
      .reduce((s, t) => s + t.affectedRunIds.length, 0),
    byPipeline: [...byPipeline.entries()]
      .map(([pipelineId, v]) => ({
        pipelineId,
        name: getPipeline(pipelineId)?.name ?? pipelineId,
        ...v,
      }))
      .sort((a, b) => b.sec - a.sec),
  }
}

export function outcomeCounts(outcomes: TestOutcome[]) {
  const counts = { pass: 0, fail: 0, flaky: 0, skip: 0 }
  for (const o of outcomes) counts[o]++
  return counts
}

/**
 * Flake rate over a sliding window of executions, oldest first: the share of
 * executed (not skipped) runs in the window that failed or needed a retry.
 */
export function rollingFlakeRate(outcomes: TestOutcome[], window = 10) {
  const points: number[] = []
  for (let end = window; end <= outcomes.length; end++) {
    const slice = outcomes.slice(end - window, end)
    const executed = slice.filter((o) => o !== "skip")
    const bad = executed.filter((o) => o !== "pass").length
    points.push(
      executed.length ? Math.round((bad / executed.length) * 1000) / 10 : 0
    )
  }
  return points
}

/* -------------------------------------------------------------------------- */
/* Coverage                                                                    */
/* -------------------------------------------------------------------------- */

export function coverageSummary(trends: CoverageTrend[]) {
  const below = trends.filter((t) => t.currentPct < t.thresholdPct)
  return {
    total: trends.length,
    passing: trends.length - below.length,
    below,
    /** Smallest headroom above the threshold among passing repos. */
    tightest: trends
      .filter((t) => t.currentPct >= t.thresholdPct)
      .sort(
        (a, b) =>
          a.currentPct - a.thresholdPct - (b.currentPct - b.thresholdPct)
      )[0],
  }
}

export const repoName = (repoId: string) =>
  getRepository(repoId)?.name ?? repoId

/* -------------------------------------------------------------------------- */
/* Performance                                                                 */
/* -------------------------------------------------------------------------- */

export function slowestSuite(suites: TestSuite[] = testSuites) {
  return [...suites].sort((a, b) => b.avgDurationSec - a.avgDurationSec)[0]
}

/** Change of a suite's duration over the 30-day trend, percent. */
export function suiteDriftPct(suite: TestSuite) {
  const t = suite.durationTrendSec
  const head = t.slice(0, 5).reduce((s, v) => s + v, 0) / 5
  const tail = t.slice(-5).reduce((s, v) => s + v, 0) / 5
  return head ? Math.round(((tail - head) / head) * 1000) / 10 : 0
}

/** Suite duration per day as chart rows keyed `date`, one key per suite. */
export function suiteTrendRows(suites: TestSuite[]) {
  return cicdDayKeys(30).map((date, i) => {
    const row: Record<string, string | number> = {
      date,
      label: cicdDayLabel(date),
    }
    for (const s of suites) row[s.name] = s.durationTrendSec[i]
    return row
  })
}

/**
 * Where test time went in the last 30 days: per pipeline, the seconds its
 * runs spent in unit versus integration or end-to-end jobs.
 */
export function testTimeByPipeline(runs: PipelineRun[]) {
  const since = new Date(
    NOW.getTime() - CICD_HISTORY_DAYS * DAY_MS
  ).toISOString()
  return testProfiles
    .map((profile) => {
      let unitSec = 0
      let integrationSec = 0
      let count = 0
      for (const r of runs) {
        if (r.pipelineId !== profile.pipelineId || r.queuedAt < since) continue
        let ran = false
        for (const j of runJobs(r)) {
          if (j.status !== "Succeeded" && j.status !== "Failed") continue
          if (j.kind === "test") {
            unitSec += j.durationSec
            ran = true
          } else if (j.kind === "integration") {
            integrationSec += j.durationSec
            ran = true
          }
        }
        if (ran) count++
      }
      return {
        pipelineId: profile.pipelineId,
        name: getPipeline(profile.pipelineId)?.name ?? profile.pipelineId,
        unitLabel: profile.framework,
        integrationLabel: profile.integrationSuite
          ? `${profile.integrationSuite} · ${profile.integrationFramework ?? profile.framework}`
          : undefined,
        unitSec,
        integrationSec,
        totalSec: unitSec + integrationSec,
        runs: count,
      }
    })
    .sort((a, b) => b.totalSec - a.totalSec)
}

/** "3h 12m" / "42m" / "58s" for aggregate durations. */
export function formatSpan(sec: number) {
  if (sec < 60) return `${Math.round(sec)}s`
  const m = Math.round(sec / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`
}
