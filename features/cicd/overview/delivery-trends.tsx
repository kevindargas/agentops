"use client"

import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon } from "lucide-react"

import { ChartCard } from "@/components/charts/chart-card"
import { CHART_HEIGHT } from "@/components/charts/chart-primitives"
import { IncidentTrendChart } from "@/components/charts/incident-trend-chart"
import { StackedBarChart } from "@/components/charts/stacked-bar-chart"
import { Eyebrow } from "@/components/shared/eyebrow"
import { StatDelta } from "@/components/shared/stat-card"
import {
  failureCategoryIcon,
  failureCategoryTone,
  formatSeconds,
  toneFill,
  toneIcon,
} from "@/features/cicd/kit"
import {
  durationTrendDaily,
  failureBreakdown,
  queueTrendDaily,
  runOutcomeDaily,
  runTotals,
  TRANSIENT_FAILURES,
  type PipelineRun,
} from "@/lib/data/cicd"
import type { WindowComparison } from "@/lib/data/metrics"

import { runWindowLabel, type OverviewPeriod } from "./period"

/** Headline number above a plot: label, value, change against the window before. */
function Figure({
  label,
  value,
  unit,
  comparison,
  upIsGood,
  showDelta,
  deltaUnit = "%",
}: {
  label: string
  value: string
  unit?: string
  comparison: WindowComparison
  upIsGood: boolean
  showDelta: boolean
  /** "%" compares relatively; "pt" shows the absolute difference. */
  deltaUnit?: "%" | "pt"
}) {
  const delta = deltaUnit === "pt" ? comparison.delta : comparison.deltaPct
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Eyebrow as="span">{label}</Eyebrow>
      <span className="flex items-center gap-2">
        <span className="flex items-baseline gap-1 text-xl font-semibold num tracking-tight tabular-nums">
          {value}
          {unit && (
            <span className="text-xs font-medium text-muted-foreground">
              {unit}
            </span>
          )}
        </span>
        {showDelta && delta !== null && (
          <StatDelta value={delta} unit={deltaUnit} upIsGood={upIsGood} />
        )}
      </span>
    </div>
  )
}

function Figures({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end gap-x-8 gap-y-3">
      {children}
    </div>
  )
}

/** Failed runs by cause; every row opens the runs list filtered to it. */
function FailureCauses({
  runs,
  period,
}: {
  runs: PipelineRun[]
  period: OverviewPeriod
}) {
  const rows = failureBreakdown(runs, period.runDays)
  const total = rows.reduce((s, r) => s + r.count, 0)
  const max = Math.max(1, ...rows.map((r) => r.count))
  const transient = rows
    .filter((r) => TRANSIENT_FAILURES.includes(r.category))
    .reduce((s, r) => s + r.count, 0)
  return (
    <ChartCard
      title="Why runs fail"
      description={`${total} failed run${total === 1 ? "" : "s"}, ${runWindowLabel(period)}`}
      action={
        <Link
          href="/cicd/runs?status=Failed"
          className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
        >
          Failed runs <ArrowRightIcon className="size-3" />
        </Link>
      }
      footer={
        total > 0 ? (
          <span>
            <span className="font-medium text-foreground tabular-nums">
              {Math.round((transient / total) * 100)}%
            </span>{" "}
            were transient (flaky test, infrastructure, timeout) and pass on a
            retry.
          </span>
        ) : undefined
      }
    >
      <ul className="-mx-2 flex flex-1 flex-col justify-between gap-0.5">
        {rows.map((row) => {
          const Icon = failureCategoryIcon(row.category)
          const tone = failureCategoryTone(row.category)
          const empty = row.count === 0
          return (
            <li key={row.category}>
              <Link
                href={`/cicd/runs?status=Failed&category=${encodeURIComponent(row.category)}`}
                aria-label={`${row.category}: ${row.count} failed runs, ${row.sharePct}%. Open in runs.`}
                className={cn(
                  "group/cause grid grid-cols-[7.5rem_minmax(0,1fr)_4.25rem] items-center gap-3 rounded-md px-2 py-1.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50",
                  empty && "opacity-55"
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
                  <Icon
                    aria-hidden
                    className={cn("size-3.5 shrink-0", toneIcon[tone])}
                  />
                  <span className="truncate">{row.category}</span>
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-muted/70">
                  <span
                    className={cn(
                      "block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
                      toneFill[tone]
                    )}
                    style={{ width: `${(row.count / max) * 100}%` }}
                  />
                </span>
                <span className="flex items-baseline justify-end gap-1.5 text-xs tabular-nums">
                  <span className="font-semibold">{row.count}</span>
                  <span className="w-8 text-right text-muted-foreground">
                    {Math.round(row.sharePct)}%
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

/**
 * Throughput and reliability over the page period: run outcomes per day,
 * failure causes, working duration and queue time.
 */
export function DeliveryTrends({
  runs,
  period,
}: {
  runs: PipelineRun[]
  period: OverviewPeriod
}) {
  const days = period.runDays
  const totals = runTotals(runs, days)
  const showDelta = period.hasPreviousRuns
  const outcomes = runOutcomeDaily(runs, days)
  const duration = durationTrendDaily(runs, days).filter((d) => d.runs > 0)
  const queue = queueTrendDaily(runs, days).filter((d) => d.runs > 0)
  const windowLabel = runWindowLabel(period)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <ChartCard
          title="Run outcomes"
          description={`Runs per day by result, ${windowLabel}`}
          action={
            <Link
              href="/cicd/runs"
              className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
            >
              All runs <ArrowRightIcon className="size-3" />
            </Link>
          }
        >
          <Figures>
            <Figure
              label="Runs"
              value={totals.runs.current.toLocaleString()}
              comparison={totals.runs}
              upIsGood
              showDelta={showDelta}
            />
            <Figure
              label="Success rate"
              value={totals.successRate.current.toFixed(1)}
              unit="%"
              comparison={totals.successRate}
              upIsGood
              showDelta={showDelta}
              deltaUnit="pt"
            />
          </Figures>
          <StackedBarChart
            data={outcomes.map((d) => ({
              name: d.label,
              succeeded: d.succeeded,
              failed: d.failed,
              canceled: d.canceled,
              other: d.other,
            }))}
            series={[
              { key: "succeeded", label: "Succeeded", color: "var(--success)" },
              { key: "failed", label: "Failed", color: "var(--destructive)" },
              {
                key: "canceled",
                label: "Canceled",
                color: "var(--muted-foreground)",
              },
              {
                key: "other",
                label: "In flight or skipped",
                color: "var(--brand)",
              },
            ]}
            height={CHART_HEIGHT.md}
            maxBarSize={22}
          />
        </ChartCard>
        <FailureCauses runs={runs} period={period} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard
          title="Run duration"
          description={`Working time of finished runs, gate waits excluded, ${windowLabel}`}
        >
          <Figures>
            <Figure
              label="Median"
              value={formatSeconds(totals.medianDurationSec.current)}
              comparison={totals.medianDurationSec}
              upIsGood={false}
              showDelta={showDelta}
            />
          </Figures>
          <IncidentTrendChart
            data={duration.map((d) => ({
              date: d.date,
              p50: d.p50,
              p95: d.p95,
            }))}
            series={[
              { key: "p50", label: "Median", color: "var(--chart-1)" },
              { key: "p95", label: "p95", color: "var(--chart-2)" },
            ]}
            height={CHART_HEIGHT.sm}
            valueFormatter={(v) => `${v.toFixed(1)} min`}
          />
        </ChartCard>
        <ChartCard
          title="Queue time"
          description={`Seconds from queued to the first job starting, ${windowLabel}`}
          action={
            <Link
              href="/cicd/runners"
              className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
            >
              Runners <ArrowRightIcon className="size-3" />
            </Link>
          }
        >
          <Figures>
            <Figure
              label="Average"
              value={formatSeconds(totals.avgQueueSec.current)}
              comparison={totals.avgQueueSec}
              upIsGood={false}
              showDelta={showDelta}
            />
          </Figures>
          <IncidentTrendChart
            data={queue.map((d) => ({ date: d.date, avg: d.avg, p95: d.p95 }))}
            series={[
              { key: "avg", label: "Average", color: "var(--chart-1)" },
              { key: "p95", label: "p95", color: "var(--chart-2)" },
            ]}
            height={CHART_HEIGHT.sm}
            valueFormatter={(v) => formatSeconds(v)}
          />
        </ChartCard>
      </div>
    </div>
  )
}
