"use client"

import Link from "next/link"

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { FlakyTest, PipelineRun } from "@/lib/data/cicd"
import { SegmentBar } from "@/features/cicd/kit"

import { FlakyTable, type FlakyRowActions } from "./flaky-table"
import { flakeBurden, formatSpan } from "./selectors"

const fills = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
  "bg-chart-6",
  "bg-chart-7",
  "bg-chart-8",
]

/**
 * Flaky tab: where the retries cost time, then the list. The burden bar only
 * counts tests that still gate, so quarantining or fixing one shrinks it.
 */
export function FlakyTab({
  tests,
  runs,
  actions,
  initialFacets,
  initialSearch,
}: {
  tests: FlakyTest[]
  runs: PipelineRun[]
  actions: FlakyRowActions
  initialFacets?: Record<string, string[]>
  initialSearch?: string
}) {
  const burden = flakeBurden(tests, runs)
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Retry burden by pipeline</CardTitle>
          <CardDescription>
            Job time re-run because a gating flaky test failed first.
            Quarantined tests no longer force a retry and are left out.
          </CardDescription>
          <CardAction className="text-right">
            <p className="text-xl leading-none font-semibold tracking-tight tabular-nums">
              {formatSpan(burden.totalSec)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {burden.retries} retried jobs
            </p>
          </CardAction>
        </CardHeader>
        <CardContent>
          {burden.byPipeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No gating test is flaky right now, so nothing is being retried.
            </p>
          ) : (
            <SegmentBar
              size="lg"
              legend
              formatValue={formatSpan}
              ariaLabel="Time lost to flaky tests by pipeline"
              segments={burden.byPipeline.map((p, i) => ({
                key: p.pipelineId,
                label: p.name,
                value: p.sec,
                fill: fills[i % fills.length],
              }))}
            />
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Runs that failed on a flaky test are listed under{" "}
            <Link
              href="/cicd/runs?category=Flaky+test"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Runs, Flaky test
            </Link>
            .
          </p>
        </CardContent>
      </Card>
      <FlakyTable
        tests={tests}
        actions={actions}
        initialFacets={initialFacets}
        initialSearch={initialSearch}
      />
    </div>
  )
}
