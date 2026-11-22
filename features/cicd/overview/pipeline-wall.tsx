"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon, WorkflowIcon } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { StateBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  RunHistoryStrip,
  RunStatusIcon,
  StatusIcon,
  TimeAgo,
  formatSeconds,
} from "@/features/cicd/kit"
import type { PipelineHealth } from "@/lib/data/cicd"

import type { OverviewPeriod } from "./period"
import type { PipelineTile } from "./selectors"

type Filter = "all" | "unhealthy" | "healthy"

const isUnhealthy = (h: PipelineHealth) => h === "Failing" || h === "Degraded"

function rateClass(rate: number | null) {
  if (rate === null) return "text-muted-foreground"
  if (rate < 60) return "text-danger-text"
  if (rate < 85) return "text-warning-text"
  return "text-foreground"
}

/** Tiles shown on phones before "Show all". */
const PHONE_LIMIT = 6

function Tile({ tile, className }: { tile: PipelineTile; className?: string }) {
  const { pipeline, stats, runs, successRate, runsInPeriod } = tile
  const last = stats.lastRun
  return (
    <li
      data-pipeline={pipeline.id}
      data-health={stats.health}
      className={cn(
        "group/tile @container/tile relative flex min-w-0 flex-col gap-2.5 rounded-lg border bg-muted/20 p-3 transition-colors focus-within:border-ring/60 hover:border-foreground/20 hover:bg-muted/40",
        className
      )}
    >
      <div className="flex items-center gap-2">
        {last ? (
          <RunStatusIcon status={last.status} className="shrink-0" />
        ) : (
          <StatusIcon status="Pending" className="shrink-0" />
        )}
        <Link
          href={`/cicd/pipelines/${pipeline.id}`}
          className="min-w-0 flex-1 truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
        >
          {pipeline.name}
        </Link>
        <StateBadge state={stats.health} size="sm" />
      </div>

      <RunHistoryStrip
        runs={runs}
        count={24}
        fluid
        scaleSec={stats.p95DurationSec || undefined}
        className="relative z-10 h-8"
      />

      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="flex items-baseline gap-1">
          <span
            className={cn(
              "text-sm font-semibold num tabular-nums",
              rateClass(successRate)
            )}
          >
            {successRate === null ? "n/a" : `${successRate.toFixed(0)}%`}
          </span>
          <span className="whitespace-nowrap text-muted-foreground">
            of {runsInPeriod} run{runsInPeriod === 1 ? "" : "s"}
          </span>
        </span>
        <span className="flex min-w-0 items-baseline gap-1.5 text-muted-foreground">
          {stats.p50DurationSec > 0 && (
            <span
              title="Median duration of successful runs"
              className="hidden whitespace-nowrap tabular-nums @[17rem]/tile:inline"
            >
              {formatSeconds(stats.p50DurationSec)} ·
            </span>
          )}
          {last && (
            <>
              <TimeAgo
                iso={last.finishedAt ?? last.queuedAt}
                className="truncate"
              />
            </>
          )}
        </span>
      </div>
    </li>
  )
}

/**
 * Every pipeline as a compact tile, worst first: last status, health, the
 * last 24 runs as a duration-and-outcome strip, success rate over the period.
 */
export function PipelineWall({
  tiles,
  period,
}: {
  tiles: PipelineTile[]
  period: OverviewPeriod
}) {
  const [filter, setFilter] = React.useState<Filter>("all")
  const [expanded, setExpanded] = React.useState(false)
  const unhealthy = tiles.filter((t) => isUnhealthy(t.stats.health)).length
  const healthy = tiles.filter((t) => t.stats.health === "Healthy").length
  const shown = tiles.filter((t) =>
    filter === "all"
      ? true
      : filter === "unhealthy"
        ? isUnhealthy(t.stats.health)
        : t.stats.health === "Healthy"
  )
  const filters: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "All", count: tiles.length },
    { value: "unhealthy", label: "Unhealthy", count: unhealthy },
    { value: "healthy", label: "Healthy", count: healthy },
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pipeline health</CardTitle>
        <CardDescription>
          Worst first. Bars are the last 24 runs: height is duration, colour is
          the result. Success rate covers the last {period.runDays} days.
        </CardDescription>
        <CardAction>
          <Link
            href="/cicd/pipelines"
            className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap underline-offset-4 hover:underline"
          >
            All pipelines <ArrowRightIcon className="size-3" />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {tiles.length > 0 && (
          <ToggleGroup
            value={[filter]}
            onValueChange={(next) => next[0] && setFilter(next[0] as Filter)}
            size="sm"
            spacing={0}
            variant="outline"
            aria-label="Filter pipelines by health"
          >
            {filters.map((f) => (
              <ToggleGroupItem
                key={f.value}
                value={f.value}
                aria-label={`${f.label}, ${f.count}`}
                className="gap-1.5 px-2 text-xs"
              >
                {f.label}
                <span className="text-muted-foreground tabular-nums">
                  {f.count}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {tiles.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<WorkflowIcon />}
            title="No pipelines yet"
            description="Pipelines show up here as soon as a repository defines one."
          />
        ) : shown.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<WorkflowIcon />}
            title={
              filter === "unhealthy"
                ? "No failing or degraded pipelines"
                : "No pipeline is fully healthy"
            }
            description={
              filter === "unhealthy"
                ? "Every enabled pipeline passed its recent runs."
                : "Each pipeline has a recent failure, is paused or has not run."
            }
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFilter("all")}
              >
                Show all {tiles.length}
              </Button>
            }
          />
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((tile, index) => (
                <Tile
                  key={tile.pipeline.id}
                  tile={tile}
                  className={cn(
                    !expanded && index >= PHONE_LIMIT && "max-sm:hidden"
                  )}
                />
              ))}
            </ul>
            {shown.length > PHONE_LIMIT && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="w-full text-muted-foreground sm:hidden"
              >
                {expanded ? "Show fewer" : `Show all ${shown.length} pipelines`}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
