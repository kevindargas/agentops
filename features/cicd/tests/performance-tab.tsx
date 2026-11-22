"use client"

import * as React from "react"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import { TimerIcon } from "lucide-react"

import { ChartCard } from "@/components/charts/chart-card"
import { CHART_HEIGHT } from "@/components/charts/chart-primitives"
import { IncidentTrendChart } from "@/components/charts/incident-trend-chart"
import {
  DataTable,
  DataTableColumnHeader,
  NumericCell,
  type DataTableFeatures,
} from "@/components/data-table"
import { StatDelta } from "@/components/shared/stat-card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  getPipeline,
  slowTests,
  testSuites,
  type PipelineRun,
  type SlowTest,
} from "@/lib/data/cicd"
import { formatMs } from "@/lib/format"
import { SegmentBar, formatSeconds } from "@/features/cicd/kit"

import {
  formatSpan,
  repoName,
  slowestSuite,
  suiteDriftPct,
  suiteTrendRows,
  testTimeByPipeline,
} from "./selectors"

const suiteColors = ["var(--chart-1)", "var(--chart-2)"]

const col = createColumnHelper<DataTableFeatures, SlowTest>()

const slowColumns = col.columns([
  col.accessor("name", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Test" />
    ),
    cell: ({ row }) => (
      <div className="min-w-0 leading-tight">
        <p
          title={row.original.name}
          className="truncate font-mono text-xs font-medium text-foreground"
        >
          {row.original.name}
        </p>
        <p
          title={row.original.file}
          className="mt-1 truncate text-2xs text-muted-foreground"
        >
          <span className="font-medium">{row.original.suite}</span> ·{" "}
          <span className="font-mono">{row.original.file}</span>
        </p>
      </div>
    ),
    enableHiding: false,
    meta: { width: "min-w-64 max-w-md", label: "Test", skeleton: "w-56" },
  }),
  col.accessor("repoId", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Repository" />
    ),
    cell: ({ getValue }) => (
      <span className="font-mono text-xs">{repoName(getValue())}</span>
    ),
    sortFn: (a, b) =>
      repoName(a.original.repoId).localeCompare(repoName(b.original.repoId)),
    meta: { width: "w-40", label: "Repository", skeleton: "w-24" },
  }),
  col.accessor("avgDurationMs", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Average" />
    ),
    cell: ({ row }) => {
      const max = slowTests[0]?.p95DurationMs ?? 1
      const t = row.original
      return (
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="relative h-1.5 w-28 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-chart-1/35"
              style={{ width: `${(t.p95DurationMs / max) * 100}%` }}
            />
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-chart-1"
              style={{ width: `${(t.avgDurationMs / max) * 100}%` }}
            />
          </span>
          <span className="text-sm font-medium tabular-nums">
            {formatMs(t.avgDurationMs)}
          </span>
        </div>
      )
    },
    meta: { width: "w-52", label: "Average", skeleton: "w-32" },
  }),
  col.accessor("p95DurationMs", {
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="p95"
        hint="95th percentile duration over the last 30 days: the lighter part of the bar."
      />
    ),
    cell: ({ getValue }) => (
      <NumericCell value={getValue()} format={formatMs} muted />
    ),
    meta: { width: "w-24", label: "p95", numeric: true, skeleton: "w-12" },
  }),
  col.accessor("runs30d", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Runs · 30d" />
    ),
    cell: ({ getValue }) => <NumericCell value={getValue()} muted />,
    meta: {
      width: "w-28",
      label: "Runs · 30d",
      numeric: true,
      skeleton: "w-10",
    },
  }),
  col.accessor((t) => (t.avgDurationMs * t.runs30d) / 1000, {
    id: "total",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Total · 30d"
        hint="Average duration times the number of runs: what speeding this test up would give back."
      />
    ),
    cell: ({ getValue }) => (
      <NumericCell value={getValue()} format={formatSpan} />
    ),
    meta: {
      width: "w-28",
      label: "Total · 30d",
      numeric: true,
      skeleton: "w-12",
    },
  }),
  col.accessor("trendPct", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="30d trend" />
    ),
    cell: ({ getValue }) =>
      getValue() === 0 ? (
        <span className="text-xs text-muted-foreground">Flat</span>
      ) : (
        <StatDelta value={getValue()} upIsGood={false} digits={0} />
      ),
    meta: { width: "w-28", label: "30d trend", skeleton: "w-12" },
  }),
])

/**
 * Performance tab: how one pipeline's suites have drifted, where the fleet's
 * test minutes go, and the individual tests worth speeding up.
 */
export function PerformanceTab({
  runs,
  pipelineId,
  onPipelineChange,
}: {
  runs: PipelineRun[]
  /** `?pipeline=`; defaults to the pipeline with the slowest suite. */
  pipelineId: string | null
  onPipelineChange: (id: string) => void
}) {
  const pipelineIds = [...new Set(testSuites.map((s) => s.pipelineId))]
  const items = pipelineIds.map((id) => ({
    value: id,
    label: getPipeline(id)?.name ?? id,
  }))
  const current =
    pipelineId && pipelineIds.includes(pipelineId)
      ? pipelineId
      : slowestSuite().pipelineId
  const suites = testSuites.filter((s) => s.pipelineId === current)
  const series = suites.map((s, i) => ({
    key: s.name,
    label: `${s.name} · ${s.framework}`,
    color: suiteColors[i % suiteColors.length],
  }))
  const time = testTimeByPipeline(runs)
  const maxTotal = Math.max(1, ...time.map((t) => t.totalSec))
  const grand = time.reduce((s, t) => s + t.totalSec, 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Suite duration"
          description="Seconds per run of each suite, daily, last 30 days"
          action={
            <Select
              items={items}
              value={current}
              onValueChange={(v) => v && onPipelineChange(String(v))}
            >
              <SelectTrigger
                size="sm"
                className="max-w-48"
                aria-label="Pipeline"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {items.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
          footer={
            <ul className="flex w-full flex-wrap gap-x-6 gap-y-1">
              {suites.map((s) => {
                const drift = suiteDriftPct(s)
                return (
                  <li key={s.id} className="flex items-center gap-1.5">
                    <span className="font-medium text-foreground">
                      {s.name}
                    </span>
                    {s.tests.toLocaleString()} tests · avg{" "}
                    {formatSeconds(s.avgDurationSec)} ·
                    <span
                      className={cn(
                        "tabular-nums",
                        drift > 5 && "text-warning-text"
                      )}
                    >
                      {drift > 0 ? "+" : ""}
                      {drift}% in 30d
                    </span>
                  </li>
                )
              })}
            </ul>
          }
        >
          <IncidentTrendChart
            data={suiteTrendRows(suites)}
            series={series}
            height={CHART_HEIGHT.md}
            valueFormatter={formatSeconds}
          />
        </ChartCard>

        <ChartCard
          title="Where test time goes"
          description={`${formatSpan(grand)} of test jobs in the last 30 days, by pipeline`}
          footer={
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-[2px] bg-chart-1" />
                Unit
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-[2px] bg-chart-2" />
                Integration and end-to-end
              </span>
              <span>Bars share one scale.</span>
            </span>
          }
        >
          <ul className="flex flex-col gap-3">
            {time.map((t) => (
              <li
                key={t.pipelineId}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem]"
              >
                <Link
                  href={`/cicd/pipelines/${t.pipelineId}`}
                  className="truncate rounded-sm text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {t.name}
                </Link>
                <span className="text-right text-sm font-medium tabular-nums sm:order-3">
                  {formatSpan(t.totalSec)}
                </span>
                <SegmentBar
                  className="col-span-2 sm:order-2 sm:col-span-1"
                  size="md"
                  total={maxTotal}
                  formatValue={formatSpan}
                  ariaLabel={`Test time of ${t.name}`}
                  segments={[
                    {
                      label: `Unit · ${t.unitLabel}`,
                      value: t.unitSec,
                      fill: "bg-chart-1",
                    },
                    {
                      label: t.integrationLabel ?? "Integration",
                      value: t.integrationSec,
                      fill: "bg-chart-2",
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </ChartCard>
      </div>

      <DataTable
        columns={slowColumns}
        data={slowTests}
        getRowId={(t) => t.id}
        getSearchText={(t) =>
          `${t.name} ${t.suite} ${t.file} ${repoName(t.repoId)}`
        }
        searchPlaceholder="Search slow tests…"
        initialSorting={[{ id: "avgDurationMs", desc: true }]}
        hidePagination
        totalLabel="slow tests"
        caption="Slowest tests with repository, average and p95 duration, runs, total time and trend"
        emptyTitle="No slow tests"
        emptyIcon={<TimerIcon />}
      />
    </div>
  )
}
