"use client"

import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { ArrowRightIcon, PlayIcon, WorkflowIcon } from "lucide-react"

import {
  DataTable,
  DataTableColumnHeader,
  type DataTableFeatures,
} from "@/components/data-table"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  pipelineRunStatuses,
  runActiveSec,
  type Pipeline,
  type PipelineRun,
} from "@/lib/data/cicd"
import {
  BranchChip,
  CommitRef,
  DurationText,
  FailureBadge,
  RunStatusBadge,
  StageDots,
  TimeAgo,
  TriggerChip,
  triggerLabel,
} from "../../kit"

const col = createColumnHelper<DataTableFeatures, PipelineRun>()

const columns = col.columns([
  col.accessor("number", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Run" />
    ),
    cell: ({ row }) => (
      <Link
        href={`/cicd/runs/${row.original.id}`}
        className="font-mono text-xs font-medium underline-offset-4 hover:underline"
      >
        #{row.original.number}
        {row.original.attempt > 1 && (
          <span className="text-muted-foreground">.{row.original.attempt}</span>
        )}
      </Link>
    ),
    enableHiding: false,
    meta: { width: "w-20", label: "Run", skeleton: "w-10" },
  }),
  col.accessor("status", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        <RunStatusBadge status={row.original.status} size="sm" />
        {row.original.failure && (
          <FailureBadge category={row.original.failure.category} size="sm" />
        )}
      </div>
    ),
    meta: { width: "w-36", label: "Status", skeleton: "w-20" },
  }),
  col.accessor((r) => r.commit.message, {
    id: "commit",
    header: "Commit",
    cell: ({ row }) => (
      <div className="flex min-w-0 flex-col gap-1">
        <CommitRef
          sha={row.original.commit.sha}
          message={
            row.original.pullRequest?.title ?? row.original.commit.message
          }
          className="max-w-80"
        />
        <BranchChip
          branch={row.original.branch}
          pullRequest={row.original.pullRequest?.number}
          className="w-fit"
        />
      </div>
    ),
    meta: { width: "min-w-64", label: "Commit", skeleton: "w-48" },
  }),
  col.display({
    id: "stages",
    header: "Stages",
    cell: ({ row }) => <StageDots stages={row.original.stages} size="sm" />,
    meta: { width: "w-32", label: "Stages", skeleton: "w-20" },
  }),
  col.accessor((r) => r.trigger.kind, {
    id: "trigger",
    header: "Trigger",
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <TriggerChip kind={row.original.trigger.kind} variant="plain" />
        {row.original.trigger.actorId && (
          <UserChip userId={row.original.trigger.actorId} hideName size="xs" />
        )}
      </div>
    ),
    meta: { width: "w-36", label: "Trigger", skeleton: "w-20" },
  }),
  col.accessor((r) => runActiveSec(r), {
    id: "duration",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Duration"
        hint="Working time. Time parked at approval gates is not counted."
      />
    ),
    cell: ({ row }) => (
      <DurationText seconds={runActiveSec(row.original) || undefined} />
    ),
    meta: { numeric: true, width: "w-24", label: "Duration", skeleton: "w-12" },
  }),
  col.accessor("queuedAt", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Started" />
    ),
    cell: ({ getValue }) => (
      <TimeAgo
        iso={getValue()}
        className="text-xs whitespace-nowrap text-muted-foreground"
      />
    ),
    meta: { width: "w-28", label: "Started", skeleton: "w-16" },
  }),
])

/** Run history of one pipeline, with status, branch and trigger facets. */
export function RunsTab({
  pipeline,
  runs,
  onRun,
}: {
  pipeline: Pipeline
  runs: PipelineRun[]
  onRun: () => void
}) {
  const branches = [...new Set(runs.map((r) => r.branch))].slice(0, 24)
  const triggers = [...new Set(runs.map((r) => r.trigger.kind))]
  return (
    <DataTable
      columns={columns}
      data={runs}
      getRowId={(r) => r.id}
      rowHref={(r) => `/cicd/runs/${r.id}`}
      getSearchText={(r) =>
        `#${r.number} ${r.id} ${r.branch} ${r.commit.sha} ${r.commit.message} ${r.pullRequest?.title ?? ""} ${r.failure?.category ?? ""}`
      }
      searchPlaceholder="Search runs…"
      facets={[
        {
          id: "status",
          title: "Status",
          options: pipelineRunStatuses.map((s) => ({ value: s, label: s })),
          getValue: (r) => r.status,
        },
        {
          id: "branch",
          title: "Branch",
          options: branches.map((b) => ({ value: b, label: b })),
          getValue: (r) => r.branch,
        },
        {
          id: "trigger",
          title: "Trigger",
          options: triggers.map((t) => ({ value: t, label: triggerLabel(t) })),
          getValue: (r) => r.trigger.kind,
        },
      ]}
      pageSize={15}
      totalLabel="runs"
      caption={`Runs of ${pipeline.name}`}
      emptyIcon={<WorkflowIcon />}
      emptyTitle="No runs yet"
      emptyMessage="This pipeline has not run. Start it by hand or wait for a trigger."
      emptyAction={
        <Button size="sm" onClick={onRun} disabled={!pipeline.enabled}>
          <PlayIcon /> Run pipeline
        </Button>
      }
      toolbar={
        <Button variant="ghost" size="sm" render={<Link href="/cicd/runs" />}>
          All pipelines <ArrowRightIcon />
        </Button>
      }
    />
  )
}
