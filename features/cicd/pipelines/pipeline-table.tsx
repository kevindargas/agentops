"use client"

import { pipelineHealthRank } from "@/lib/data/cicd"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import { CirclePauseIcon, WorkflowIcon } from "lucide-react"

import {
  DataTable,
  DataTableColumnHeader,
  type DataTableFeatures,
} from "@/components/data-table"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { describeTrigger } from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"
import {
  DurationText,
  ProviderIcon,
  RunHistoryStrip,
  RunStatusIcon,
  StageDots,
  TimeAgo,
  TriggerChip,
} from "../kit"
import { PipelineRowActions, type PipelineRow } from "./row"

const col = createColumnHelper<DataTableFeatures, PipelineRow>()

export function successTone(rate: number | null) {
  if (rate === null) return "text-muted-foreground"
  if (rate >= 90) return "text-foreground"
  if (rate >= 75) return "text-warning-text"
  return "text-danger-text"
}

const columns = col.columns([
  col.accessor((r) => r.pipeline.name, {
    id: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Pipeline" />
    ),
    cell: ({ row }) => {
      const { pipeline, repo, stats } = row.original
      return (
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 shrink-0">
            {!pipeline.enabled ? (
              <CirclePauseIcon
                className="size-4 text-muted-foreground"
                role="img"
                aria-label="Paused"
              />
            ) : stats.lastRun ? (
              <RunStatusIcon status={stats.lastRun.status} />
            ) : (
              <RunStatusIcon status="Skipped" decorative />
            )}
          </span>
          <div className="min-w-0">
            <Link
              href={`/cicd/pipelines/${pipeline.id}`}
              className="block truncate font-medium underline-offset-4 hover:underline"
            >
              {pipeline.name}
            </Link>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {repo && <ProviderIcon provider={repo.provider} decorative />}
              <span className="truncate font-mono">
                {repo?.fullName ?? pipeline.repoId}
              </span>
              <span aria-hidden>·</span>
              <span className="shrink-0">{pipeline.kind}</span>
            </p>
          </div>
        </div>
      )
    },
    enableHiding: false,
    meta: { width: "min-w-56", label: "Pipeline", skeleton: "w-40" },
  }),
  col.accessor((r) => r.stats.health, {
    id: "health",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Health"
        hint="Failing: three failures in a row or under 60% success over 7 days. Degraded: the last run failed or success is under 85%."
      />
    ),
    cell: ({ row }) => {
      const { stats, pipeline } = row.original
      return (
        <span title={pipeline.pausedReason}>
          <StateBadge state={stats.health} size="sm" />
        </span>
      )
    },
    sortFn: (a, b) =>
      pipelineHealthRank[a.original.stats.health] -
      pipelineHealthRank[b.original.stats.health],
    meta: { width: "w-24", label: "Health", skeleton: "w-16" },
  }),
  col.accessor((r) => r.stats.lastRun?.queuedAt ?? "", {
    id: "lastRun",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last run" />
    ),
    cell: ({ row }) => {
      const run = row.original.stats.lastRun
      if (!run)
        return <span className="text-xs text-muted-foreground">Never run</span>
      return (
        <div className="flex flex-col gap-1">
          <StageDots stages={run.stages} size="sm" />
          <p className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
            <Link
              href={`/cicd/runs/${run.id}`}
              className="font-mono text-foreground underline-offset-4 hover:underline"
            >
              #{run.number}
            </Link>
            <TimeAgo iso={run.queuedAt} />
          </p>
        </div>
      )
    },
    meta: { width: "w-36", label: "Last run", skeleton: "w-24" },
  }),
  col.display({
    id: "history",
    header: "History",
    cell: ({ row }) => (
      <RunHistoryStrip
        runs={row.original.runs}
        count={16}
        scaleSec={row.original.stats.p95DurationSec || undefined}
      />
    ),
    meta: { width: "w-32", label: "History", skeleton: "w-28" },
  }),
  col.accessor((r) => r.stats.successRate7d ?? -1, {
    id: "success",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Success"
        hint="Share of finished runs that succeeded in the last 7 days."
      />
    ),
    cell: ({ row }) => {
      const { successRate7d, runs7d } = row.original.stats
      return (
        <div className="flex flex-col items-end">
          <span className={cn("font-medium", successTone(successRate7d))}>
            {successRate7d === null ? "–" : `${Math.round(successRate7d)}%`}
          </span>
          <span className="text-2xs text-muted-foreground">
            {runs7d} {runs7d === 1 ? "run" : "runs"}
          </span>
        </div>
      )
    },
    meta: { numeric: true, width: "w-20", label: "Success", skeleton: "w-10" },
  }),
  col.accessor((r) => r.stats.p50DurationSec, {
    id: "p50",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="p50"
        hint="Median working time of successful runs over 30 days. Time parked at approval gates is not counted."
      />
    ),
    cell: ({ row }) => (
      <DurationText seconds={row.original.stats.p50DurationSec || undefined} />
    ),
    meta: { numeric: true, width: "w-20", label: "p50", skeleton: "w-12" },
  }),
  col.display({
    id: "triggers",
    header: "Triggers",
    cell: ({ row }) => (
      <div className="flex items-center gap-1.5">
        {row.original.pipeline.triggers.map((t) => (
          <TriggerChip
            key={t.kind}
            kind={t.kind}
            variant="icon"
            label={describeTrigger(t)}
          />
        ))}
      </div>
    ),
    meta: { width: "w-20", label: "Triggers", skeleton: "w-14" },
  }),
  col.accessor((r) => getUser(r.pipeline.ownerId)?.name ?? "", {
    id: "owner",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Owner" />
    ),
    cell: ({ row }) => (
      <UserChip userId={row.original.pipeline.ownerId} hideName />
    ),
    meta: { width: "w-14", label: "Owner", skeleton: "w-8" },
  }),
  col.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => <PipelineRowActions row={row.original} compact />,
    enableHiding: false,
    meta: { width: "w-20", align: "right", label: "Actions" },
  }),
])

/** Signature row: status, stage dots, history strip, health figures. */
export function PipelineTable({
  rows,
  filtered,
  onClear,
  emptyAction,
}: {
  rows: PipelineRow[]
  /** Search or a facet is active, for the empty-state copy. */
  filtered: boolean
  onClear: React.ReactNode
  emptyAction?: React.ReactNode
}) {
  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(r) => r.pipeline.id}
      rowHref={(r) => `/cicd/pipelines/${r.pipeline.id}`}
      hideToolbar
      pageSize={20}
      totalLabel="pipelines"
      caption="Pipelines with their last run, history and health"
      emptyIcon={<WorkflowIcon />}
      emptyTitle={
        filtered ? "No pipeline matches these filters" : "No pipelines yet"
      }
      emptyMessage={
        filtered
          ? "Change the search or clear a filter to see more."
          : "Create one from a template to build, test and deploy a repository."
      }
      emptyAction={filtered ? onClear : emptyAction}
    />
  )
}
