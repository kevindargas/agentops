"use client"

import { setUrlParams, useUrlParam } from "../use-url-state"
import * as React from "react"

import { CountPill } from "@/components/shared/count-pill"
import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  coverageTrends,
  flakyTestSummary,
  getPipeline,
  testTotals,
  type FlakyTest,
} from "@/lib/data/cicd"
import { formatSeconds } from "@/features/cicd/kit"

import { flakyTestStore, runStore } from "../store"
import { fixedTestStore } from "./actions"
import { CoverageTab } from "./coverage-tab"
import { FlakyDialogs, type FlakyDialogState } from "./flaky-dialogs"
import { FlakySheet } from "./flaky-sheet"
import { FlakyTab } from "./flaky-tab"
import type { FlakyRowActions } from "./flaky-table"
import { PerformanceTab } from "./performance-tab"
import {
  coverageSummary,
  flakeBurden,
  formatSpan,
  repoName,
  slowestSuite,
} from "./selectors"

const tabs = ["flaky", "coverage", "performance"] as const
type TestsTab = (typeof tabs)[number]
const isTab = (v: string | null): v is TestsTab => tabs.includes(v as TestsTab)

/**
 * /cicd/tests. Stat cards and all three tabs read `runStore` and
 * `flakyTestStore`, so a run that finishes in the session or a test that is
 * quarantined, reassigned or fixed moves every figure on the page.
 *
 * Query params: `?tab=flaky|coverage|performance`; `?test=<tst-id>` opens the
 * flaky-test sheet; `?repo=<repo-id>` selects the coverage repository and
 * preselects the flaky Repository facet; `?pipeline=<pl-id>` selects the
 * suite-duration pipeline and preselects the flaky Pipeline facet; `?q=`
 * seeds the flaky search.
 */
export function TestsView() {
  const runs = runStore.use()
  const tests = flakyTestStore.use()
  const { fixed } = fixedTestStore.use()

  const [tabParam] = useUrlParam("tab")
  const [testId, setTestId] = useUrlParam("test")
  const [repoId] = useUrlParam("repo")
  const [pipelineId] = useUrlParam("pipeline")
  const [query] = useUrlParam("q")
  const [dialog, setDialog] = React.useState<FlakyDialogState>(null)

  const tab: TestsTab = isTab(tabParam) ? tabParam : "flaky"
  const week = testTotals(runs, 7)
  const month = testTotals(runs, 30)
  const summary = flakyTestSummary(tests)
  const burden = flakeBurden(tests, runs)
  const trends = coverageTrends(runs)
  const coverage = coverageSummary(trends)
  const slowest = slowestSuite()
  const selected = tests.find((t) => t.id === testId)

  const actions: FlakyRowActions = {
    onOpen: (id) => setTestId(id),
    onQuarantine: (t: FlakyTest) => setDialog({ kind: "quarantine", test: t }),
    onUnquarantine: (t: FlakyTest) =>
      setDialog({ kind: "unquarantine", test: t }),
    onFix: (t: FlakyTest) => setDialog({ kind: "fix", test: t }),
  }

  const initialFacets = {
    ...(repoId ? { repo: [repoId] } : {}),
    ...(pipelineId ? { pipeline: [pipelineId] } : {}),
  }

  return (
    <>
      <StatGrid columns={5}>
        <StatCard
          label="Pass rate · 7d"
          value={week.passRatePct.toFixed(1)}
          unit="%"
          delta={Math.round((week.passRatePct - month.passRatePct) * 10) / 10}
          deltaUnit=" pt"
          hint={`${week.failedRuns} of ${week.runsWithTests} runs failed tests · vs 30d`}
        />
        <StatCard
          label="Flaky tests gating"
          value={summary.active}
          hint={
            `${summary.quarantined} quarantined` +
            (fixed.length ? ` · ${fixed.length} fixed this session` : "") +
            ` · avg ${summary.avgFlakeRatePct}% flake`
          }
        />
        <StatCard
          label="Time lost to flakes · 30d"
          value={formatSpan(burden.totalSec)}
          hint={
            burden.byPipeline[0]
              ? `${burden.retries} retried jobs · most in ${burden.byPipeline[0].name}`
              : "No retries from gating tests"
          }
        />
        <StatCard
          label="Coverage above threshold"
          value={coverage.passing}
          unit={`/ ${coverage.total}`}
          hint={
            coverage.below.length
              ? `Below: ${coverage.below.map((t) => repoName(t.repoId)).join(", ")}`
              : "Every repository holds its line"
          }
          href="/cicd/tests?tab=coverage"
        />
        <StatCard
          label="Slowest suite"
          value={formatSeconds(slowest.avgDurationSec)}
          hint={`${getPipeline(slowest.pipelineId)?.name ?? slowest.pipelineId} · ${slowest.name}`}
          href={`/cicd/tests?tab=performance&pipeline=${slowest.pipelineId}`}
        />
      </StatGrid>

      <Tabs
        value={tab}
        onValueChange={(v) =>
          setUrlParams({ tab: v === "flaky" ? null : String(v) })
        }
        className="gap-4"
      >
        <TabsList aria-label="Test insight sections">
          <TabsTrigger value="flaky">
            Flaky
            <CountPill
              count={summary.active}
              tone={summary.active ? "warning" : "muted"}
              label="gating"
            />
          </TabsTrigger>
          <TabsTrigger value="coverage">
            Coverage
            {coverage.below.length > 0 && (
              <CountPill
                count={coverage.below.length}
                tone="danger"
                label="below threshold"
              />
            )}
          </TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
        </TabsList>
        <TabsContent value="flaky">
          <FlakyTab
            // Facets are seeded once per `?repo=` / `?pipeline=`.
            key={`${repoId ?? ""}|${pipelineId ?? ""}`}
            tests={tests}
            runs={runs}
            actions={actions}
            initialFacets={initialFacets}
            initialSearch={query ?? undefined}
          />
        </TabsContent>
        <TabsContent value="coverage">
          <CoverageTab
            trends={trends}
            selectedRepoId={repoId}
            onSelect={(id) => setUrlParams({ repo: id })}
          />
        </TabsContent>
        <TabsContent value="performance">
          <PerformanceTab
            runs={runs}
            pipelineId={pipelineId}
            onPipelineChange={(id) => setUrlParams({ pipeline: id })}
          />
        </TabsContent>
      </Tabs>

      <FlakySheet
        open={Boolean(testId)}
        test={selected}
        missingId={testId ?? undefined}
        runs={runs}
        onClose={() => setTestId(null)}
        onQuarantine={actions.onQuarantine}
        onUnquarantine={actions.onUnquarantine}
        onFix={actions.onFix}
      />

      <FlakyDialogs
        state={dialog}
        onClose={() => setDialog(null)}
        onFixed={(id) => {
          if (id === testId) setTestId(null)
        }}
      />
    </>
  )
}
