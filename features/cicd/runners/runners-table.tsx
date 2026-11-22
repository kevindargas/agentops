"use client"

import * as React from "react"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import { MoreHorizontalIcon, PlusIcon, ServerIcon } from "lucide-react"

import {
  DataTable,
  DataTableColumnHeader,
  EmptyValue,
  NumericCell,
  actionsColumnMeta,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { Section } from "@/components/shared/page-header"
import { StateBadge } from "@/components/shared/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Runner, RunnerPool } from "@/lib/data/cicd"

import { JobStatusIcon, TimeAgo } from "../kit"
import { runStore } from "../store"
import {
  currentJobOf,
  displayStatus,
  fleetMetaStore,
  isOutdated,
  runnerStatusOrder,
} from "./fleet"
import { runnerActions } from "./runner-actions"

const col = createColumnHelper<DataTableFeatures, Runner>()

function StatusCell({ runner }: { runner: Runner }) {
  const { paused } = fleetMetaStore.use()
  const status = displayStatus(runner, paused)
  return (
    <StateBadge
      state={status}
      size="sm"
      pulse={status === "Busy" || status === "Provisioning"}
    />
  )
}

function CurrentJobCell({ runner }: { runner: Runner }) {
  const runs = runStore.use()
  const current = currentJobOf(runner, runs)
  if (!current) return <EmptyValue />
  return (
    <Link
      href={`/cicd/runs/${current.run.id}`}
      className="group/job flex max-w-72 min-w-0 items-center gap-2 rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <JobStatusIcon status={current.job.status} className="shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium underline decoration-transparent underline-offset-4 group-hover/job:decoration-muted-foreground/60">
          {current.job.name}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {current.pipelineName} #{current.run.number}
        </span>
      </span>
    </Link>
  )
}

export function VersionTag({
  version,
  className,
}: {
  version: string
  className?: string
}) {
  const outdated = isOutdated(version)
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="font-mono text-xs tabular-nums">{version}</span>
      {outdated && (
        <Badge
          variant="outline"
          className="h-4.5 border-warning/35 bg-warning/15 px-1.5 text-3xs font-medium text-warning-text"
        >
          Outdated
        </Badge>
      )}
    </span>
  )
}

function UtilizationCell({ pct }: { pct: number }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span
        aria-hidden
        className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block"
      >
        <span
          className="block h-full rounded-full bg-chart-1"
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="w-8 text-right text-sm tabular-nums">{pct}%</span>
    </span>
  )
}

function ActionsCell({
  runner,
  onRemove,
}: {
  runner: Runner
  onRemove: (id: string) => void
}) {
  const { paused } = fleetMetaStore.use()
  const actions = runnerActions(runner, displayStatus(runner, paused), onRemove)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Actions for ${runner.name}`}
            className="text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {actions.map((a) => (
          <React.Fragment key={a.id}>
            {a.destructive && <DropdownMenuSeparator />}
            <DropdownMenuItem
              disabled={Boolean(a.disabledReason)}
              variant={a.destructive ? "destructive" : "default"}
              onClick={a.run}
              className="items-start"
            >
              <a.icon className="mt-0.5" />
              <span className="min-w-0">
                {a.label}
                {a.disabledReason && (
                  <span className="block text-xs leading-snug whitespace-normal text-muted-foreground">
                    {a.disabledReason}
                  </span>
                )}
              </span>
            </DropdownMenuItem>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function RunnersTable({
  runners,
  pools,
  initialPoolId,
  onOpenRunner,
  onRemove,
  onRegister,
}: {
  runners: Runner[]
  pools: RunnerPool[]
  /** Preselects the pool facet. */
  initialPoolId?: string
  onOpenRunner: (id: string) => void
  onRemove: (id: string) => void
  onRegister: () => void
}) {
  const { paused } = fleetMetaStore.use()

  const columns = React.useMemo(() => {
    const poolName = (id: string) => pools.find((p) => p.id === id)?.name ?? id
    return col.columns([
      col.accessor("name", {
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Runner" />
        ),
        cell: ({ row }) => (
          <span className="block min-w-0">
            <span className="block truncate font-mono text-xs font-medium">
              {row.original.name}
            </span>
            <span className="block truncate font-mono text-2xs text-muted-foreground">
              {row.original.ip}
            </span>
          </span>
        ),
        meta: { width: "min-w-40", label: "Runner", skeleton: "w-32" },
      }),
      col.accessor((r) => poolName(r.poolId), {
        id: "pool",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Pool" />
        ),
        cell: ({ getValue }) => (
          <span className="text-sm whitespace-nowrap">{getValue()}</span>
        ),
        meta: { width: "w-40", label: "Pool", skeleton: "w-24" },
      }),
      col.accessor("status", {
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => <StatusCell runner={row.original} />,
        sortFn: (a, b) =>
          runnerStatusOrder.indexOf(a.original.status) -
          runnerStatusOrder.indexOf(b.original.status),
        meta: { width: "w-32", label: "Status", skeleton: "w-16 rounded-full" },
      }),
      col.display({
        id: "job",
        header: "Current job",
        cell: ({ row }) => <CurrentJobCell runner={row.original} />,
        meta: { width: "min-w-48", label: "Current job", skeleton: "w-40" },
      }),
      col.accessor("version", {
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Agent" />
        ),
        cell: ({ getValue }) => <VersionTag version={getValue()} />,
        meta: { width: "w-36", label: "Agent version", skeleton: "w-16" },
      }),
      col.accessor("utilization24hPct", {
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Busy · 24h"
            hint="Share of the last 24 hours the runner spent on jobs."
          />
        ),
        cell: ({ getValue }) => <UtilizationCell pct={getValue()} />,
        meta: { numeric: true, width: "w-36", label: "Busy · 24h" },
      }),
      col.accessor("jobs24h", {
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Jobs · 24h" />
        ),
        cell: ({ getValue }) => <NumericCell value={getValue()} />,
        meta: { numeric: true, width: "w-24", label: "Jobs · 24h" },
      }),
      col.accessor("lastSeen", {
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Last seen" />
        ),
        sortFn: "datetime",
        cell: ({ row }) =>
          row.original.status === "Provisioning" ? (
            <span className="text-xs text-muted-foreground">Not yet</span>
          ) : (
            <TimeAgo
              iso={row.original.lastSeen}
              className={cn(
                "text-xs whitespace-nowrap",
                row.original.status === "Offline"
                  ? "text-warning-text"
                  : "text-muted-foreground"
              )}
            />
          ),
        meta: { width: "w-28", label: "Last seen", skeleton: "w-16" },
      }),
      col.display({
        id: "actions",
        cell: ({ row }) => (
          <ActionsCell runner={row.original} onRemove={onRemove} />
        ),
        meta: actionsColumnMeta,
      }),
    ])
  }, [pools, onRemove])

  const facets = React.useMemo<FacetDef<Runner>[]>(
    () => [
      {
        id: "pool",
        title: "Pool",
        options: pools.map((p) => ({ value: p.id, label: p.name })),
        getValue: (r) => r.poolId,
      },
      {
        id: "status",
        title: "Status",
        options: runnerStatusOrder.map((s) => ({ value: s, label: s })),
        getValue: (r) => displayStatus(r, paused),
      },
      {
        id: "agent",
        title: "Agent",
        options: [
          { value: "current", label: "Current" },
          { value: "outdated", label: "Outdated" },
        ],
        getValue: (r) => (isOutdated(r.version) ? "outdated" : "current"),
      },
    ],
    [pools, paused]
  )

  return (
    <Section
      title="Runners"
      count={runners.length}
      description="Drain a runner to stop it after its job, pause an idle one to hold it out of scheduling."
      className="min-w-0"
    >
      <DataTable
        columns={columns}
        data={runners}
        getRowId={(r) => r.id}
        getSearchText={(r) => `${r.name} ${r.ip} ${r.version} ${r.poolId}`}
        searchPlaceholder="Search runners..."
        facets={facets}
        initialFacets={initialPoolId ? { pool: [initialPoolId] } : undefined}
        initialSorting={[{ id: "name", desc: false }]}
        onRowClick={(r) => onOpenRunner(r.id)}
        pageSize={12}
        totalLabel="runners"
        caption="Runners with their pool, status, current job, agent version and activity"
        emptyIcon={<ServerIcon />}
        emptyTitle="No runners registered"
        emptyMessage="Register a runner to give this workspace somewhere to run jobs."
        emptyAction={
          <Button size="sm" onClick={onRegister}>
            <PlusIcon /> Register runner
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={onRegister}>
            <PlusIcon /> Register runner
          </Button>
        }
      />
    </Section>
  )
}
