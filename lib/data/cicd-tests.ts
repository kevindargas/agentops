/**
 * Test insights: suites, flaky tests, slow tests and coverage. Flaky tests
 * point at the real runs they broke, and coverage is read off the test
 * summaries of main-branch runs, so these pages agree with the run records.
 */

import { getPipeline, cicdHash } from "./cicd-core"
import { pipelineRuns } from "./cicd-runs"
import {
  flakyTestSeeds,
  testProfiles,
  type TestProfile,
} from "./cicd-test-catalog"
import type {
  CoverageTrend,
  FlakyTest,
  PipelineRun,
  SlowTest,
  TestOutcome,
  TestSuite,
} from "./cicd-types"
import { createRng, daysAgo, NOW } from "./seed"

const DAY = 86_400_000
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

/** `2026-11-05` for a timestamp, in UTC. */
export function cicdDayKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 10)
}

/** `Nov 5` for a day key or timestamp, in UTC. */
export function cicdDayLabel(day: string | number) {
  const d = new Date(typeof day === "number" ? day : `${day}T00:00:00Z`)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
}

/** The last `days` day keys, oldest first, ending today. */
export function cicdDayKeys(days: number) {
  const today = Math.floor(NOW.getTime() / DAY) * DAY
  return Array.from({ length: days }, (_, i) =>
    cicdDayKey(today - (days - 1 - i) * DAY)
  )
}

/* -------------------------------------------------------------------------- */
/* Suites                                                                      */
/* -------------------------------------------------------------------------- */

function suite(
  profile: TestProfile,
  kind: "unit" | "integration"
): TestSuite | undefined {
  const integration = kind === "integration"
  if (integration && !profile.integrationSuite) return undefined
  const name = integration ? profile.integrationSuite! : profile.suite
  const rng = createRng(cicdHash(`suite:${profile.pipelineId}:${name}`))
  const job = getPipeline(profile.pipelineId)
    ?.stages.flatMap((s) => s.jobs)
    .find((j) => j.kind === (integration ? "integration" : "test"))
  const base = job?.typicalSec ?? 120
  const drift = (rng() - 0.35) * 0.3
  const flaky = flakyTestSeeds.filter(
    (f) => f.pipelineId === profile.pipelineId && f.suite === name
  )
  const flakeLoad = flaky.reduce((s, f) => s + f.flakeRatePct, 0)
  const durationTrendSec = Array.from({ length: 30 }, (_, i) =>
    Math.round(base * (1 + (drift * i) / 29) * (0.94 + rng() * 0.12))
  )
  const passRateTrend = Array.from(
    { length: 30 },
    () =>
      Math.round(
        Math.max(
          70,
          Math.min(
            100,
            99.6 - flakeLoad * 0.35 - rng() * (2 + flakeLoad * 0.25)
          )
        ) * 10
      ) / 10
  )
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  return {
    id: `suite-${profile.pipelineId.replace(/^pl-/, "")}-${name}`,
    repoId: profile.repoId,
    pipelineId: profile.pipelineId,
    name,
    framework: integration
      ? (profile.integrationFramework ?? profile.framework)
      : profile.framework,
    tests: integration ? (profile.integrationTests ?? 0) : profile.tests,
    durationTrendSec,
    passRateTrend,
    passRate30d: Math.round(mean(passRateTrend) * 10) / 10,
    avgDurationSec: Math.round(mean(durationTrendSec)),
  }
}

/** Unit and integration suites of every pipeline that runs tests. */
export const testSuites: TestSuite[] = testProfiles.flatMap((p) =>
  [suite(p, "unit"), suite(p, "integration")].filter(
    (s): s is TestSuite => s !== undefined
  )
)

export function suitesForRepo(repoId: string, list: TestSuite[] = testSuites) {
  return list.filter((s) => s.repoId === repoId)
}

/* -------------------------------------------------------------------------- */
/* Flaky tests                                                                 */
/* -------------------------------------------------------------------------- */

function buildFlakyTests(): FlakyTest[] {
  return flakyTestSeeds.map((seed) => {
    const rng = createRng(cicdHash(`flaky:${seed.id}`))
    const failed = pipelineRuns.filter(
      (r) =>
        r.pipelineId === seed.pipelineId && r.failure?.testName === seed.name
    )
    // Runs where the test passed only on a retry.
    const retried = pipelineRuns.filter(
      (r) =>
        r.pipelineId === seed.pipelineId &&
        r.tests &&
        !failed.includes(r) &&
        cicdHash(`${r.id}:${seed.id}`) % 1000 < seed.flakeRatePct * 9
    )
    const affected = [...failed, ...retried]
      .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))
      .slice(0, 10)
    const outcomes: TestOutcome[] = Array.from({ length: 30 }, () => {
      if (seed.quarantined && rng() < 0.45) return "skip"
      const r = rng() * 100
      if (r < seed.flakeRatePct * 0.45) return "fail"
      if (r < seed.flakeRatePct * 1.7) return "flaky"
      return "pass"
    })
    // The newest executions reflect the newest affected runs.
    if (failed[0] && !seed.quarantined)
      outcomes[29 - (cicdHash(seed.id) % 4)] = "fail"
    const lastFailed = failed[0]?.finishedAt ?? daysAgo(1 + rng() * 9)
    return {
      id: seed.id,
      name: seed.name,
      suite: seed.suite,
      file: seed.file,
      repoId: getPipeline(seed.pipelineId)!.repoId,
      pipelineId: seed.pipelineId,
      flakeRatePct: seed.flakeRatePct,
      outcomes,
      firstSeen: daysAgo(seed.firstSeenDays),
      lastFailed,
      quarantined: seed.quarantined,
      ownerId: seed.ownerId,
      avgDurationMs: seed.avgDurationMs,
      failureMessage: seed.error,
      affectedRunIds: affected.map((r) => r.id),
    }
  })
}

/** Known flaky tests, worst flake rate first. */
export const flakyTests: FlakyTest[] = buildFlakyTests().sort(
  (a, b) => b.flakeRatePct - a.flakeRatePct
)

export function getFlakyTest(id?: string) {
  return flakyTests.find((t) => t.id === id)
}

/** Headline figures for the flaky-test list. */
export function flakyTestSummary(list: FlakyTest[] = flakyTests) {
  const active = list.filter((t) => !t.quarantined)
  return {
    total: list.length,
    quarantined: list.length - active.length,
    active: active.length,
    avgFlakeRatePct: active.length
      ? Math.round(
          (active.reduce((s, t) => s + t.flakeRatePct, 0) / active.length) * 10
        ) / 10
      : 0,
    /** Runs in the seed that failed or retried because of a listed test. */
    affectedRuns: new Set(list.flatMap((t) => t.affectedRunIds)).size,
  }
}

/* -------------------------------------------------------------------------- */
/* Slow tests                                                                  */
/* -------------------------------------------------------------------------- */

const slowSeeds: [string, string, string, string, number, number][] = [
  [
    "pl-portal-web-ci",
    "e2e",
    "e2e/checkout/full-purchase.spec.ts",
    "checkout › completes a purchase with 3-D Secure",
    41_800,
    18,
  ],
  [
    "pl-payments-svc-ci",
    "integration",
    "src/integrationTest/kotlin/settlement/SettlementReplayIT.kt",
    "SettlementReplayIT.replaysAFullDayOfCaptures",
    38_200,
    6,
  ],
  [
    "pl-agent-runtime-ci",
    "integration",
    "test/router/soak_test.go",
    "TestRouter_SoakAcrossProviders",
    31_600,
    -4,
  ],
  [
    "pl-portal-web-ci",
    "e2e",
    "e2e/catalog/bulk-order.spec.ts",
    "catalog › bulk orders 25 items",
    27_400,
    31,
  ],
  [
    "pl-it-helpdesk-ci",
    "unit",
    "tests/flows/test_onboarding.py",
    "test_new_hire_onboarding_flow",
    19_300,
    12,
  ],
  [
    "pl-support-triage-ci",
    "unit",
    "tests/graph/test_full_graph.py",
    "test_full_graph_on_recorded_conversations",
    16_900,
    3,
  ],
  [
    "pl-payments-svc-ci",
    "integration",
    "src/integrationTest/kotlin/ledger/LedgerMigrationIT.kt",
    "LedgerMigrationIT.migratesFromSchemaV41",
    15_200,
    0,
  ],
  [
    "pl-agent-runtime-ci",
    "integration",
    "test/gateway/backpressure_test.go",
    "TestGateway_ToolCallBackpressure",
    12_400,
    9,
  ],
  [
    "pl-change-risk-ci",
    "unit",
    "tests/scoring/test_backtest.py",
    "test_backtest_against_last_quarter_changes",
    11_700,
    -7,
  ],
  [
    "pl-ops-analyst-ci",
    "unit",
    "tests/semantic/test_sql_generation.py",
    "test_generates_sql_for_every_verified_metric",
    9_800,
    4,
  ],
  [
    "pl-policy-answers-ci",
    "unit",
    "tests/retrieval/test_reindex.py",
    "test_reindex_preserves_acl_filters",
    8_600,
    2,
  ],
  [
    "pl-portal-web-ci",
    "unit",
    "src/features/catalog/cart.test.ts",
    "cart › recalculates totals for 500 line items",
    4_300,
    22,
  ],
]

/** Slowest tests across the pipelines, slowest first. */
export const slowTests: SlowTest[] = slowSeeds.map(
  ([pipelineId, suiteName, file, name, avg, trend], i) => ({
    id: `slow-${String(i + 1).padStart(3, "0")}`,
    name,
    suite: suiteName,
    file,
    repoId: getPipeline(pipelineId)!.repoId,
    avgDurationMs: avg,
    p95DurationMs: Math.round(avg * (1.28 + (cicdHash(name) % 40) / 100)),
    runs30d: pipelineRuns.filter((r) => r.pipelineId === pipelineId && r.tests)
      .length,
    trendPct: trend,
  })
)

/* -------------------------------------------------------------------------- */
/* Coverage and run-derived totals                                             */
/* -------------------------------------------------------------------------- */

/**
 * Line coverage of a repository's default branch per day, carried forward on
 * days without a main build. Null when the repository has no test profile.
 */
export function coverageTrend(
  repoId: string,
  runs: PipelineRun[] = pipelineRuns,
  days = 30
): CoverageTrend | null {
  const profile = testProfiles.find((p) => p.repoId === repoId)
  if (!profile) return null
  const byDay = new Map<string, { at: string; pct: number }>()
  for (const r of runs) {
    if (r.repoId !== repoId || r.pullRequest || !r.tests) continue
    const key = r.queuedAt.slice(0, 10)
    const seen = byDay.get(key)
    if (!seen || r.queuedAt > seen.at)
      byDay.set(key, { at: r.queuedAt, pct: r.tests.coveragePct })
  }
  let last = profile.coverageFrom
  const points = cicdDayKeys(days).map((date) => {
    last = byDay.get(date)?.pct ?? last
    return { date, label: cicdDayLabel(date), pct: last }
  })
  const currentPct = points[points.length - 1].pct
  return {
    repoId,
    thresholdPct: profile.coverageThreshold,
    currentPct,
    deltaPct: Math.round((currentPct - points[0].pct) * 10) / 10,
    points,
  }
}

/** Coverage trends of every repository with tests. */
export function coverageTrends(runs: PipelineRun[] = pipelineRuns, days = 30) {
  return testProfiles
    .map((p) => coverageTrend(p.repoId, runs, days))
    .filter((c): c is CoverageTrend => c !== null)
}

/** Test totals over runs queued in the last `days`. */
export function testTotals(runs: PipelineRun[] = pipelineRuns, days = 7) {
  const since = new Date(NOW.getTime() - days * DAY).toISOString()
  let executed = 0
  let failed = 0
  let flaky = 0
  let skipped = 0
  let runsWithTests = 0
  let failedRuns = 0
  for (const r of runs) {
    if (!r.tests || r.queuedAt < since) continue
    runsWithTests++
    executed += r.tests.passed + r.tests.failed
    failed += r.tests.failed
    flaky += r.tests.flaky
    skipped += r.tests.skipped
    if (r.tests.failed) failedRuns++
  }
  return {
    runsWithTests,
    failedRuns,
    executed,
    failed,
    flaky,
    skipped,
    /** Share of test-running runs whose tests all passed, percent. */
    passRatePct: runsWithTests
      ? Math.round(((runsWithTests - failedRuns) / runsWithTests) * 1000) / 10
      : 100,
  }
}

/** Per-day counts of runs by test result, oldest first. */
export function testResultDaily(runs: PipelineRun[] = pipelineRuns, days = 30) {
  const rows = new Map(
    cicdDayKeys(days).map((date) => [
      date,
      { date, label: cicdDayLabel(date), passed: 0, failed: 0, flaky: 0 },
    ])
  )
  for (const r of runs) {
    const row = rows.get(r.queuedAt.slice(0, 10))
    if (!row || !r.tests) continue
    if (r.tests.failed)
      row[r.failure?.category === "Flaky test" ? "flaky" : "failed"]++
    else row.passed++
  }
  return [...rows.values()]
}

/** Tests that failed most often in the given runs, most failures first. */
export function mostFailingTests(
  runs: PipelineRun[] = pipelineRuns,
  limit = 10
) {
  const counts = new Map<
    string,
    {
      name: string
      suite: string
      file: string
      pipelineId: string
      flakyTestId?: string
      failures: number
      lastRunId: string
      lastAt: string
    }
  >()
  for (const r of runs)
    for (const t of r.tests?.failedTests ?? []) {
      const key = `${r.pipelineId}:${t.name}`
      const seen = counts.get(key)
      if (!seen)
        counts.set(key, {
          name: t.name,
          suite: t.suite,
          file: t.file,
          pipelineId: r.pipelineId,
          flakyTestId: t.flakyTestId,
          failures: 1,
          lastRunId: r.id,
          lastAt: r.queuedAt,
        })
      else {
        seen.failures++
        if (r.queuedAt > seen.lastAt) {
          seen.lastAt = r.queuedAt
          seen.lastRunId = r.id
        }
      }
    }
  return [...counts.values()]
    .sort((a, b) => b.failures - a.failures || b.lastAt.localeCompare(a.lastAt))
    .slice(0, limit)
}
