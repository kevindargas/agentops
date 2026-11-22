"use client"

import { cn } from "cn"
import {
  BoxesIcon,
  CloudIcon,
  CpuIcon,
  SlidersHorizontalIcon,
  ServerIcon,
  type LucideIcon,
} from "lucide-react"

import { Sparkline } from "@/components/charts/sparkline"
import { Section } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  poolCost24h,
  poolSeriesSummary,
  queuedJobsByPool,
  runnerSummary,
  runnersForPool,
  type PipelineRun,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"
import { formatCost } from "@/lib/format"

import { MonoTag, formatSeconds } from "../kit"
import { CapacityGrid, CapacityLegend } from "./capacity-grid"

export const poolKindIcon: Record<RunnerPool["kind"], LucideIcon> = {
  Hosted: CloudIcon,
  "Self-hosted": ServerIcon,
  "Kubernetes autoscaled": BoxesIcon,
}

export function poolSpec(pool: RunnerPool) {
  return `${pool.os} · ${pool.arch} · ${pool.vcpu} vCPU · ${pool.ramGb} GB${pool.gpu ? ` · ${pool.gpu}` : ""}`
}

/**
 * The fleet as one board: a row per pool with the same columns, so the
 * capacity grids line up and a saturated pool stands out against its
 * neighbours. Stacks into cards on narrow screens.
 */
export function PoolsBoard({
  pools,
  runners,
  runs,
  paused,
  onOpenPool,
  onOpenRunner,
}: {
  pools: RunnerPool[]
  runners: Runner[]
  runs: PipelineRun[]
  paused: string[]
  onOpenPool: (id: string) => void
  onOpenRunner: (id: string) => void
}) {
  const queued = queuedJobsByPool(runs)
  return (
    <Section
      title="Pools"
      count={pools.length}
      description="Every square is a runner. Click one to open it; hover a busy one to see its job."
      actions={<CapacityLegend className="hidden md:flex" />}
    >
      <CapacityLegend className="md:hidden" />
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1.1fr)_8.5rem_8.5rem_6.5rem_2rem] gap-x-6 border-b bg-muted/40 px-5 py-2 text-2xs font-medium tracking-wide text-muted-foreground uppercase xl:grid">
          <span>Pool</span>
          <span>Capacity now</span>
          <span>Utilization · 24h</span>
          <span>Queue wait · 24h</span>
          <span className="text-right">Spend · 24h</span>
          <span className="sr-only">Scaling</span>
        </div>
        <ul className="divide-y">
          {pools.map((pool) => (
            <PoolRow
              key={pool.id}
              pool={pool}
              members={runnersForPool(pool.id, runners)}
              runs={runs}
              paused={paused}
              queued={queued[pool.id] ?? 0}
              onOpenPool={onOpenPool}
              onOpenRunner={onOpenRunner}
            />
          ))}
        </ul>
      </div>
    </Section>
  )
}

function PoolRow({
  pool,
  members,
  runs,
  paused,
  queued,
  onOpenPool,
  onOpenRunner,
}: {
  pool: RunnerPool
  members: Runner[]
  runs: PipelineRun[]
  paused: string[]
  queued: number
  onOpenPool: (id: string) => void
  onOpenRunner: (id: string) => void
}) {
  const summary = runnerSummary(members)
  const series = poolSeriesSummary(pool)
  const KindIcon = poolKindIcon[pool.kind]
  const saturated = summary.online > 0 && summary.idle === 0
  const slots = pool.autoscale
    ? Math.max(pool.autoscale.max, members.length)
    : members.length
  const utilization = pool.series24h.map((p) => p.utilizationPct)
  const waits = pool.series24h.map((p) => p.waitSec)

  return (
    <li
      data-pool={pool.id}
      className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1.1fr)_8.5rem_8.5rem_6.5rem_2rem] xl:items-center"
    >
      {/* Identity */}
      <div className="col-span-2 min-w-0 space-y-1.5 xl:col-span-1">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenPool(pool.id)}
            className="truncate rounded-xs text-sm font-semibold tracking-tight underline decoration-transparent underline-offset-4 outline-none hover:decoration-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {pool.name}
          </button>
          <Badge
            variant="outline"
            className="shrink-0 gap-1 text-muted-foreground"
          >
            <KindIcon className="size-3" />
            {pool.kind}
          </Badge>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {pool.labels.map((l, i) => (
            <MonoTag
              key={l}
              value={l}
              copyable={i === 0}
              variant={i === 0 ? "muted" : "outline"}
            />
          ))}
        </div>
        <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          <CpuIcon className="size-3 shrink-0" />
          <span className="truncate">{poolSpec(pool)}</span>
        </p>
      </div>

      {/* Capacity */}
      <div className="col-span-2 min-w-0 space-y-2 xl:col-span-1">
        {/* One line, one note: the row height must not change as jobs start
            and finish, or the cells below would move under the pointer. */}
        <p className="flex items-baseline gap-x-2 overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
          <span className="text-sm font-semibold text-foreground tabular-nums">
            {summary.busy}
            <span className="font-normal text-muted-foreground">
              {" "}
              of {summary.online} busy
            </span>
          </span>
          {queued > 0 ? (
            <span
              className={cn(
                "font-medium tabular-nums",
                saturated ? "text-danger-text" : "text-warning-text"
              )}
            >
              {queued} queued
            </span>
          ) : saturated ? (
            <span className="font-medium text-warning-text">No headroom</span>
          ) : pool.autoscale ? (
            <span className="truncate tabular-nums">
              scales {pool.autoscale.min} to {pool.autoscale.max}
            </span>
          ) : null}
        </p>
        <CapacityGrid
          members={members}
          runs={runs}
          paused={paused}
          slots={slots}
          onOpenRunner={onOpenRunner}
        />
      </div>

      {/* Utilization */}
      <Trend
        label="Utilization · 24h"
        value={`${series.avgUtilizationPct}%`}
        hint={`peak ${series.peakUtilizationPct}%`}
        hintTone={series.peakUtilizationPct >= 90 ? "warning" : undefined}
      >
        <Sparkline
          data={utilization}
          color="var(--chart-1)"
          domain={[0, 100]}
          className="h-8 w-full"
        />
      </Trend>

      {/* Queue wait */}
      <Trend
        label="Queue wait · 24h"
        value={formatSeconds(series.avgWaitSec)}
        hint={`p95 ${formatSeconds(series.p95WaitSec)}`}
        hintTone={series.p95WaitSec >= 45 ? "warning" : undefined}
      >
        <Sparkline
          data={waits}
          color="var(--chart-2)"
          domain={[0, Math.max(60, ...waits)]}
          className="h-8 w-full"
        />
      </Trend>

      {/* Spend */}
      <div className="col-span-2 flex items-baseline justify-between gap-2 sm:col-span-1 xl:block xl:text-right">
        <p className="text-2xs font-medium tracking-wide text-muted-foreground uppercase xl:hidden">
          Spend · 24h
        </p>
        <div>
          <p className="text-sm font-semibold tabular-nums">
            {formatCost(poolCost24h(pool))}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatCost(pool.costPerMinute, 3)}/min
          </p>
        </div>
      </div>

      {/* Scaling */}
      <div className="col-span-2 flex justify-end sm:col-span-1 xl:col-span-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Scaling for ${pool.name}`}
                onClick={() => onOpenPool(pool.id)}
                className="hidden text-muted-foreground xl:inline-flex"
              />
            }
          >
            <SlidersHorizontalIcon />
          </TooltipTrigger>
          <TooltipContent>Capacity and scaling</TooltipContent>
        </Tooltip>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenPool(pool.id)}
          className="xl:hidden"
        >
          <SlidersHorizontalIcon /> Capacity and scaling
        </Button>
      </div>
    </li>
  )
}

function Trend({
  label,
  value,
  hint,
  hintTone,
  children,
}: {
  label: string
  value: string
  hint: string
  hintTone?: "warning"
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase xl:hidden">
        {label}
      </p>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold tabular-nums">{value}</span>
        <span
          className={cn(
            "text-xs tabular-nums",
            hintTone === "warning"
              ? "font-medium text-warning-text"
              : "text-muted-foreground"
          )}
        >
          {hint}
        </span>
      </div>
      {children}
    </div>
  )
}
