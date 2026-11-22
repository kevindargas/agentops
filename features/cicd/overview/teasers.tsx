"use client"

import Link from "next/link"
import { ArrowRightIcon, FlaskConicalIcon } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { StatDelta } from "@/components/shared/stat-card"
import { StateBadge } from "@/components/shared/status-badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  OutcomeStrip,
  SegmentBar,
  jobKindLabel,
  type Segment,
} from "@/features/cicd/kit"
import {
  costByPipeline,
  flakyTestSummary,
  queuedJobsByPool,
  runnerSummary,
  runTotals,
  type FlakyTest,
  type Pipeline,
  type PipelineRun,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"
import { formatCurrency, formatNumber } from "@/lib/format"

import { runWindowLabel, type OverviewPeriod } from "./period"
import { minutesByJobKind } from "./selectors"

function MoreLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap underline-offset-4 hover:underline"
    >
      {children} <ArrowRightIcon className="size-3" />
    </Link>
  )
}

function Headline({
  label,
  value,
  unit,
  delta,
}: {
  label: string
  value: string
  unit?: string
  /** Percent change; omitted when there is no earlier window. */
  delta?: number | null
}) {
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
        {delta !== undefined && delta !== null && (
          <StatDelta value={delta} upIsGood={false} />
        )}
      </span>
    </div>
  )
}

const kindFills = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
]

/** Runner minutes and spend, where the minutes go and who spends them. */
export function BuildCostCard({
  runs,
  pipelines,
  period,
}: {
  runs: PipelineRun[]
  pipelines: Pipeline[]
  period: OverviewPeriod
}) {
  const totals = runTotals(runs, period.runDays)
  const byKind = minutesByJobKind(runs, period.runDays)
  const top = byKind.slice(0, 5)
  const rest = byKind.slice(5).reduce((s, r) => s + r.minutes, 0)
  const segments: Segment[] = [
    ...top.map((row, i) => ({
      key: row.kind,
      label: jobKindLabel(row.kind),
      value: row.minutes,
      fill: kindFills[i],
    })),
    ...(rest > 0
      ? [{ key: "other", label: "Other", value: rest, tone: "muted" as const }]
      : []),
  ]
  const costly = costByPipeline(runs, period.runDays, pipelines)
    .filter((p) => p.cost > 0)
    .slice(0, 4)
  const maxCost = Math.max(1, ...costly.map((p) => p.cost))
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Build minutes and cost</CardTitle>
        <CardDescription>
          Runner time billed, {runWindowLabel(period)}
        </CardDescription>
        <CardAction>
          <MoreLink href="/cicd/runners">Runners</MoreLink>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Headline
            label="Minutes"
            value={formatNumber(totals.buildMinutes.current)}
            delta={
              period.hasPreviousRuns ? totals.buildMinutes.deltaPct : undefined
            }
          />
          <Headline
            label="Cost"
            value={formatCurrency(totals.cost.current)}
            delta={period.hasPreviousRuns ? totals.cost.deltaPct : undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Eyebrow as="span">Where the minutes go</Eyebrow>
          <SegmentBar
            segments={segments}
            size="lg"
            legend
            formatValue={(v) => `${formatNumber(v)} min`}
            ariaLabel="Runner minutes by job kind"
          />
        </div>
        <div className="mt-auto flex flex-col gap-1.5">
          <Eyebrow as="span">Costliest pipelines</Eyebrow>
          <ul className="flex flex-col">
            {costly.map((row) => (
              <li key={row.pipelineId}>
                <Link
                  href={`/cicd/pipelines/${row.pipelineId}`}
                  className="group/cost -mx-2 grid grid-cols-[minmax(0,1fr)_4.5rem_3.75rem] items-center gap-3 rounded-md px-2 py-1 text-xs transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                >
                  <span className="truncate font-medium">{row.name}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-chart-1"
                      style={{ width: `${(row.cost / maxCost) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-medium tabular-nums">
                    {formatCurrency(row.cost)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}

/** The tests that fail without a code change, worst first. */
export function FlakyTestsCard({ tests }: { tests: FlakyTest[] }) {
  const summary = flakyTestSummary(tests)
  const top = [...tests]
    .sort(
      (a, b) =>
        Number(a.quarantined) - Number(b.quarantined) ||
        b.flakeRatePct - a.flakeRatePct
    )
    .slice(0, 5)
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Flaky tests</CardTitle>
        <CardDescription className="tabular-nums">
          {summary.active} active · {summary.quarantined} quarantined ·{" "}
          {summary.affectedRuns} runs hit
        </CardDescription>
        <CardAction>
          <MoreLink href="/cicd/tests">Test insights</MoreLink>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {top.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<FlaskConicalIcon />}
            title="No flaky tests"
            description="Tests that pass and fail on the same commit are listed here."
          />
        ) : (
          <ul className="-my-1 flex flex-1 flex-col justify-between divide-y">
            {top.map((test) => (
              <li
                key={test.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2"
              >
                <Link
                  href={`/cicd/tests?test=${test.id}`}
                  className="truncate font-mono text-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
                  title={test.name}
                >
                  {test.name}
                </Link>
                <span className="text-right text-xs font-semibold tabular-nums">
                  {test.flakeRatePct.toFixed(1)}%
                </span>
                <OutcomeStrip outcomes={test.outcomes} size="md" />
                <span className="flex justify-end">
                  {test.quarantined ? (
                    <StateBadge state="Quarantined" size="sm" />
                  ) : (
                    <span className="text-2xs text-muted-foreground">
                      last 30 runs
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** How full each runner pool is right now, and what is waiting on it. */
export function RunnerSaturationCard({
  pools,
  runners,
  runs,
}: {
  pools: RunnerPool[]
  runners: Runner[]
  runs: PipelineRun[]
}) {
  const fleet = runnerSummary(runners)
  const queued = queuedJobsByPool(runs)
  const queuedTotal = Object.values(queued).reduce((s, n) => s + n, 0)
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Runner saturation</CardTitle>
        <CardDescription className="tabular-nums">
          {fleet.busy} of {fleet.online} online runners busy
          {fleet.offline ? ` · ${fleet.offline} offline` : ""}
        </CardDescription>
        <CardAction>
          <MoreLink href="/cicd/runners">Runners</MoreLink>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Headline
            label="Busy now"
            value={String(fleet.utilizationPct)}
            unit="%"
          />
          <Headline label="Jobs waiting" value={String(queuedTotal)} />
        </div>
        <ul className="flex flex-1 flex-col justify-between gap-1">
          {pools.map((pool) => {
            const own = runners.filter((r) => r.poolId === pool.id)
            const s = runnerSummary(own)
            const waiting = queued[pool.id] ?? 0
            return (
              <li key={pool.id}>
                <Link
                  href={`/cicd/runners?pool=${pool.id}`}
                  className="-mx-2 flex flex-col gap-1.5 rounded-md px-2 py-1.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                >
                  <span className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="truncate font-medium">{pool.name}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {waiting > 0 && (
                        <span className="font-medium text-warning-text">
                          {waiting} waiting ·{" "}
                        </span>
                      )}
                      <span className="font-medium text-foreground">
                        {s.busy}
                      </span>{" "}
                      of {s.online} busy
                    </span>
                  </span>
                  <SegmentBar
                    size="sm"
                    total={Math.max(1, s.total)}
                    segments={[
                      { label: "Busy", value: s.busy, tone: "progress" },
                      { label: "Draining", value: s.draining, tone: "warning" },
                      {
                        label: "Provisioning",
                        value: s.provisioning,
                        tone: "neutral",
                      },
                      { label: "Offline", value: s.offline, tone: "danger" },
                    ]}
                    ariaLabel={`${pool.name} runners`}
                  />
                </Link>
              </li>
            )
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Empty track is idle capacity.
        </p>
      </CardContent>
    </Card>
  )
}
