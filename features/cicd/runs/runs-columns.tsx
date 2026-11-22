"use client"

import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import {
  BanIcon,
  LinkIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
  RotateCwIcon,
  WorkflowIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  DataTableColumnHeader,
  EmptyValue,
  actionsColumnMeta,
  selectColumn,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { toneClasses } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  failureCategories,
  getPipeline,
  isRunActive,
  pipelineRunStatuses,
  runActiveSec,
  type Pipeline,
  type PipelineRun,
  type PipelineRunStatus,
} from "@/lib/data/cicd"
import { formatCost } from "@/lib/format"

import {
  BranchChip,
  CommitRef,
  DurationText,
  LiveDuration,
  MonoTag,
  RunStatusIcon,
  StageDots,
  TimeAgo,
  TriggerChip,
  runStatusTone,
  triggerLabel,
} from "../kit"
import { waitingGate } from "@/lib/data/cicd"

const col = createColumnHelper<DataTableFeatures, PipelineRun>()

const pipelineName = (run: PipelineRun) =>
  getPipeline(run.pipelineId)?.name ?? run.pipelineId

const statusOrder = Object.fromEntries(
  pipelineRunStatuses.map((s, i) => [s, i])
) as Record<PipelineRunStatus, number>

/** The line under the pipeline name: status in words plus what matters about it. */
function StatusLine({ run }: { run: PipelineRun }) {
  const gate = waitingGate(run)
  const detail =
    run.status === "Failed"
      ? run.failure?.category
      : run.status === "Waiting approval" && gate
        ? `${gate.approvals.filter((a) => a.status === "Approved").length} of ${gate.requiredApprovals} approvals`
        : undefined
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      <span
        className={cn(
          "shrink-0 font-medium",
          toneClasses[runStatusTone(run.status)].text
        )}
      >
        {run.status}
      </span>
      {detail && (
        <span className="truncate text-muted-foreground">· {detail}</span>
      )}
      {run.status === "Queued" && (
        <span className="truncate text-muted-foreground">
          · for <LiveDuration since={run.queuedAt} />
        </span>
      )}
    </span>
  )
}

export interface RunRowActions {
  onCancel: (run: PipelineRun) => void
  onRerun: (run: PipelineRun, failedOnly: boolean) => void
}

function RowMenu({
  run,
  actions,
}: {
  run: PipelineRun
  actions: RunRowActions
}) {
  const active = isRunActive(run)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${pipelineName(run)} #${run.number}`}
            className="text-muted-foreground data-popup-open:bg-muted"
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {active ? (
          <DropdownMenuItem
            variant="destructive"
            onClick={() => actions.onCancel(run)}
          >
            <BanIcon /> Cancel run
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onClick={() => actions.onRerun(run, false)}>
              <RotateCwIcon /> Re-run all jobs
            </DropdownMenuItem>
            {run.status === "Failed" && (
              <DropdownMenuItem onClick={() => actions.onRerun(run, true)}>
                <RotateCcwIcon /> Re-run failed jobs
              </DropdownMenuItem>
            )}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          render={<Link href={`/cicd/pipelines/${run.pipelineId}`} />}
        >
          <WorkflowIcon /> Open pipeline
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            const url = `${window.location.origin}/cicd/runs/${run.id}`
            void navigator.clipboard
              ?.writeText(url)
              .then(() => toast.success("Link copied", { description: url }))
              .catch(() =>
                toast.error("Clipboard is not available in this browser")
              )
          }}
        >
          <LinkIcon /> Copy link
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function buildRunColumns(actions: RunRowActions) {
  return col.columns([
    selectColumn<PipelineRun>(),
    col.accessor((r) => `${pipelineName(r)} ${r.number}`, {
      id: "run",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Run" />
      ),
      cell: ({ row }) => {
        const run = row.original
        return (
          <div className="flex min-w-0 items-start gap-2.5">
            <RunStatusIcon status={run.status} className="mt-0.5 shrink-0" />
            <div className="min-w-0 leading-tight">
              <p className="flex min-w-0 items-baseline gap-1.5">
                <Link
                  href={`/cicd/runs/${run.id}`}
                  className="truncate font-medium text-foreground underline-offset-4 hover:underline"
                  title={pipelineName(run)}
                >
                  {pipelineName(run)}
                </Link>
                <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  #{run.number}
                </span>
                {run.attempt > 1 && (
                  <span
                    className="shrink-0 rounded-sm bg-muted px-1 text-2xs font-medium text-muted-foreground"
                    title={`Attempt ${run.attempt} of this run`}
                  >
                    try {run.attempt}
                  </span>
                )}
              </p>
              <div className="mt-0.5">
                <StatusLine run={run} />
              </div>
            </div>
          </div>
        )
      },
      sortFn: (a, b) =>
        pipelineName(a.original).localeCompare(pipelineName(b.original)) ||
        a.original.number - b.original.number,
      enableHiding: false,
      meta: { width: "min-w-56", label: "Run", skeleton: "w-44" },
    }),
    col.accessor("status", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Stages" />
      ),
      cell: ({ row }) => <StageDots stages={row.original.stages} />,
      sortFn: (a, b) =>
        statusOrder[a.original.status] - statusOrder[b.original.status],
      meta: { width: "w-32", label: "Stages", skeleton: "w-24" },
    }),
    col.accessor((r) => r.commit.message, {
      id: "commit",
      header: "Commit",
      cell: ({ row }) => {
        const run = row.original
        return (
          <div className="flex w-64 max-w-full min-w-0 flex-col gap-1 2xl:w-96">
            <CommitRef
              sha={run.commit.sha}
              message={run.pullRequest?.title ?? run.commit.message}
              authorId={run.commit.authorId}
            />
            <span className="flex min-w-0 items-center gap-1.5">
              <BranchChip
                branch={run.trigger.tag ?? run.branch}
                tag={Boolean(run.trigger.tag)}
                pullRequest={run.pullRequest?.number}
                className="max-w-56"
              />
              {run.version && !run.trigger.tag && (
                <MonoTag value={run.version} className="shrink-0" />
              )}
            </span>
          </div>
        )
      },
      enableSorting: false,
      meta: { label: "Commit", skeleton: "w-56" },
    }),
    col.accessor((r) => r.trigger.kind, {
      id: "trigger",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Trigger" />
      ),
      cell: ({ row }) => {
        const { kind, actorId } = row.original.trigger
        return (
          <div className="flex min-w-0 flex-col gap-1">
            <TriggerChip kind={kind} variant="plain" />
            {actorId ? (
              <UserChip
                userId={actorId}
                size="xs"
                className="text-muted-foreground"
              />
            ) : (
              <span className="text-xs text-muted-foreground">
                {kind === "schedule" ? "Scheduler" : "System"}
              </span>
            )}
          </div>
        )
      },
      meta: { width: "w-36", label: "Trigger and actor", skeleton: "w-24" },
    }),
    col.accessor((r) => runActiveSec(r), {
      id: "duration",
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title="Duration"
          hint="Time spent working. Hours parked at a manual approval gate are not counted."
        />
      ),
      cell: ({ row }) => {
        const run = row.original
        if (run.status === "Queued" || run.status === "Skipped")
          return <EmptyValue />
        return (
          <DurationText
            seconds={runActiveSec(run)}
            className={cn(run.status === "Running" && "text-brand")}
          />
        )
      },
      meta: { numeric: true, width: "w-24", label: "Duration" },
    }),
    col.accessor("queueSec", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Queue" />
      ),
      cell: ({ getValue }) => (
        <DurationText seconds={getValue()} className="text-muted-foreground" />
      ),
      meta: { numeric: true, width: "w-20", label: "Queue time" },
    }),
    col.accessor("cost", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Cost" />
      ),
      cell: ({ getValue }) => (
        <span className="text-muted-foreground">
          {formatCost(getValue(), 3)}
        </span>
      ),
      meta: { numeric: true, width: "w-20", label: "Runner cost" },
    }),
    col.accessor((r) => r.startedAt ?? r.queuedAt, {
      id: "started",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Started" />
      ),
      cell: ({ getValue }) => (
        <TimeAgo iso={getValue()} className="text-muted-foreground" />
      ),
      sortFn: "basic",
      meta: { width: "w-28", label: "Started", skeleton: "w-16" },
    }),
    col.display({
      id: "actions",
      cell: ({ row }) => <RowMenu run={row.original} actions={actions} />,
      enableHiding: false,
      meta: actionsColumnMeta,
    }),
  ])
}

/** Facets for the runs table; `pipelines` and `branches` follow the stores. */
export function buildRunFacets(
  pipelines: Pipeline[],
  branches: string[]
): FacetDef<PipelineRun>[] {
  return [
    {
      id: "status",
      title: "Status",
      options: pipelineRunStatuses.map((s) => ({
        value: s,
        label: s,
        icon: <RunStatusIcon status={s} decorative className="size-3.5" />,
      })),
      getValue: (r) => r.status,
    },
    {
      id: "pipeline",
      title: "Pipeline",
      options: pipelines.map((p) => ({ value: p.id, label: p.name })),
      getValue: (r) => r.pipelineId,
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
      options: (
        [
          "push",
          "pull_request",
          "tag",
          "schedule",
          "manual",
          "upstream",
        ] as const
      ).map((k) => ({ value: k, label: triggerLabel(k) })),
      getValue: (r) => r.trigger.kind,
    },
    {
      id: "category",
      title: "Failure",
      options: failureCategories.map((c) => ({ value: c, label: c })),
      getValue: (r) => (r.failure ? [r.failure.category] : []),
    },
  ]
}
