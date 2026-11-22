"use client"

import * as React from "react"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import { RocketIcon, Undo2Icon } from "lucide-react"

import { ChartCard } from "@/components/charts/chart-card"
import { StackedBarChart } from "@/components/charts/stacked-bar-chart"
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { RecordLink } from "@/components/shared/record-link"
import { UserChip } from "@/components/shared/user-chip"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  deploymentsDaily,
  getCicdEnvironment,
  repositories,
  type CicdDeployment,
  type CicdDeploymentStatus,
  type DeployStrategy,
} from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"

import {
  DeploymentStatusBadge,
  DurationText,
  EnvChip,
  MonoTag,
  TimeAgo,
} from "../kit"
import { deploymentStore, environmentStore } from "../store"
import { useEnvironmentActions } from "./actions"
import { ServiceName } from "./parts"
import {
  environmentCadence,
  repoName,
  shortEnvName,
  type EnvironmentCadence,
} from "./selectors"

const statuses: CicdDeploymentStatus[] = [
  "In progress",
  "Waiting approval",
  "Succeeded",
  "Failed",
  "Rolled back",
  "Canceled",
]
const strategies: DeployStrategy[] = [
  "Rolling",
  "Blue-green",
  "Canary",
  "Recreate",
]
const statusOrder = Object.fromEntries(statuses.map((s, i) => [s, i]))

const col = createColumnHelper<DataTableFeatures, CicdDeployment>()

const columns = col.columns([
  col.accessor("id", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Deployment" />
    ),
    cell: ({ row }) => (
      <span className="inline-flex items-center gap-1.5">
        <span className="font-mono text-xs font-medium">{row.original.id}</span>
        {row.original.rollbackOf && (
          <Undo2Icon
            className="size-3 text-muted-foreground"
            aria-label="Rollback"
          />
        )}
      </span>
    ),
    enableHiding: false,
    meta: { width: "w-28", label: "Deployment", skeleton: "w-16" },
  }),
  col.accessor((d) => repoName(d.repoId), {
    id: "service",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Service" />
    ),
    cell: ({ row }) => <ServiceName repoId={row.original.repoId} />,
    meta: { width: "w-44", label: "Service", skeleton: "w-28" },
  }),
  col.accessor("version", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Version" />
    ),
    cell: ({ getValue }) => <MonoTag value={getValue()} />,
    meta: { width: "w-36", label: "Version", skeleton: "w-20" },
  }),
  col.accessor((d) => getCicdEnvironment(d.envId)?.name ?? d.envId, {
    id: "environment",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Environment" />
    ),
    cell: ({ row }) => <EnvironmentCell envId={row.original.envId} />,
    meta: { width: "w-48", label: "Environment", skeleton: "w-28" },
  }),
  col.accessor("status", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => (
      <DeploymentStatusBadge
        status={row.original.status}
        size="sm"
        label={
          row.original.status === "In progress"
            ? `In progress · ${row.original.progressPct}%`
            : row.original.status === "Waiting approval"
              ? `Waiting · ${row.original.approvals.filter((a) => a.status === "Approved").length} of ${row.original.requiredApprovals}`
              : undefined
        }
      />
    ),
    sortFn: (a, b) =>
      statusOrder[a.original.status] - statusOrder[b.original.status],
    meta: { width: "w-40", label: "Status", skeleton: "w-24 rounded-full" },
  }),
  col.accessor("strategy", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Strategy" />
    ),
    cell: ({ getValue }) => (
      <span className="text-xs text-muted-foreground">{getValue()}</span>
    ),
    meta: { width: "w-28", label: "Strategy", skeleton: "w-16" },
  }),
  col.accessor((d) => getUser(d.deployedById)?.name ?? "", {
    id: "deployer",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Deployed by" />
    ),
    cell: ({ row }) => (
      <UserChip userId={row.original.deployedById} size="xs" />
    ),
    meta: { width: "w-40", label: "Deployed by", skeleton: "w-24" },
  }),
  col.accessor("commitsIncluded", {
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Commits"
        hint="Commits shipped since the previous deployment of the service to the same environment."
      />
    ),
    cell: ({ getValue }) => (
      <span className="text-xs tabular-nums">{getValue()}</span>
    ),
    meta: { width: "w-24", label: "Commits", skeleton: "w-8" },
  }),
  col.accessor("durationSec", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Duration" />
    ),
    cell: ({ row }) =>
      row.original.status === "Waiting approval" ||
      row.original.status === "Canceled" ? (
        <span className="text-xs text-muted-foreground">–</span>
      ) : (
        <DurationText seconds={row.original.durationSec} className="text-xs" />
      ),
    meta: { width: "w-24", label: "Duration", skeleton: "w-12" },
  }),
  col.accessor((d) => d.runId ?? "", {
    id: "run",
    header: "Run",
    cell: ({ row }) =>
      row.original.runId ? (
        // The row opens the deployment sheet; the run link must not.
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
        <span onClick={(e) => e.stopPropagation()}>
          <RecordLink number={row.original.runId} auto />
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">
          {row.original.rollbackOf ? "Rollback" : "Manual"}
        </span>
      ),
    enableSorting: false,
    meta: { width: "w-28", label: "Run", skeleton: "w-16" },
  }),
  col.accessor((d) => d.finishedAt ?? d.startedAt, {
    id: "when",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="When" />
    ),
    cell: ({ getValue }) => (
      <TimeAgo iso={getValue()} className="text-xs text-muted-foreground" />
    ),
    meta: { width: "w-32", label: "When", skeleton: "w-16" },
  }),
])

function EnvironmentCell({ envId }: { envId: string }) {
  const env = environmentStore.use().find((e) => e.id === envId)
  if (!env) return <span className="font-mono text-xs">{envId}</span>
  return (
    <EnvChip
      name={env.name}
      tier={env.tier}
      locked={Boolean(env.lock)}
      size="sm"
    />
  )
}

/** Deployment history: cadence per environment, daily outcomes, full table. */
export function DeploymentsTab({
  initialFacets,
}: {
  /** Seeds the facets once, e.g. `{ environment: ["env-svc-prod"] }`. */
  initialFacets?: Record<string, string[]>
}) {
  const actions = useEnvironmentActions()
  const deployments = deploymentStore.use()
  const envs = environmentStore.use()
  const daily = React.useMemo(
    () => deploymentsDaily(deployments, 30),
    [deployments]
  )
  const cadence = React.useMemo(
    () => environmentCadence(deployments, envs, 30),
    [deployments, envs]
  )
  const failed30 = daily.reduce((n, d) => n + d.failed, 0)
  const total30 = daily.reduce((n, d) => n + d.total, 0)

  const facets: FacetDef<CicdDeployment>[] = [
    {
      id: "environment",
      title: "Environment",
      options: envs.map((e) => ({ value: e.id, label: e.name })),
      getValue: (d) => d.envId,
    },
    {
      id: "status",
      title: "Status",
      options: statuses.map((s) => ({ value: s, label: s })),
      getValue: (d) => d.status,
    },
    {
      id: "service",
      title: "Service",
      options: repositories
        .filter((r) => deployments.some((d) => d.repoId === r.id))
        .map((r) => ({ value: r.id, label: r.name })),
      getValue: (d) => d.repoId,
    },
    {
      id: "strategy",
      title: "Strategy",
      options: strategies.map((s) => ({ value: s, label: s })),
      getValue: (d) => d.strategy,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-5">
        <ChartCard
          className="xl:col-span-2"
          title="Cadence by environment"
          description="Deployments per day over the last 30 days"
        >
          <CadenceGrid rows={cadence} />
        </ChartCard>
        <ChartCard
          className="xl:col-span-3"
          title="Outcomes per day"
          description="Finished deployments across every environment"
          footer={
            total30
              ? `${failed30} of ${total30} deployments in 30 days failed or were rolled back.`
              : "No finished deployments in the last 30 days."
          }
        >
          <StackedBarChart
            data={daily}
            xKey="label"
            height={220}
            maxBarSize={14}
            series={[
              { key: "succeeded", label: "Succeeded", color: "var(--success)" },
              {
                key: "failed",
                label: "Failed or rolled back",
                color: "var(--destructive)",
              },
            ]}
          />
        </ChartCard>
      </div>

      <DataTable
        columns={columns}
        data={deployments}
        getRowId={(d) => d.id}
        getSearchText={(d) =>
          `${d.id} ${d.version} ${repoName(d.repoId)} ${getCicdEnvironment(d.envId)?.name ?? ""} ${d.status} ${d.strategy} ${d.runId ?? ""} ${d.changeNumber ?? ""} ${getUser(d.deployedById)?.name ?? ""}`
        }
        searchPlaceholder="Search deployments…"
        facets={facets}
        initialFacets={initialFacets}
        initialSorting={[{ id: "when", desc: true }]}
        initialColumnVisibility={{ commitsIncluded: false }}
        onRowClick={(d) => actions.openDeployment(d.id)}
        totalLabel="deployments"
        caption="Deployments with service, version, environment, status, strategy, deployer, duration and run"
        selectionLabel={(n) => (n === 1 ? "deployment" : "deployments")}
        emptyTitle="No deployments"
        emptyMessage="Deployments appear here when a pipeline deploys or a build is promoted from the lanes."
        emptyIcon={<RocketIcon />}
      />
    </div>
  )
}

/**
 * One row per environment: 30 daily columns whose height is the number of
 * deployments that day, with failed or rolled-back ones stacked in red, then
 * the weekly rate. All rows share one scale so environments compare.
 */
function CadenceGrid({ rows }: { rows: EnvironmentCadence[] }) {
  const actions = useEnvironmentActions()
  const max = Math.max(
    1,
    ...rows.flatMap((r) => r.days.map((d) => d.ok + d.bad))
  )
  return (
    <div className="flex flex-1 flex-col justify-between gap-2.5">
      {rows.map((row) => (
        <div
          key={row.env.id}
          className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] items-end gap-3"
        >
          <button
            type="button"
            onClick={() => actions.openEnvironment(row.env.id)}
            className="flex min-w-0 flex-col items-start gap-0.5 rounded-xs text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="max-w-full truncate text-xs font-medium hover:underline">
              {shortEnvName(row.env)}
            </span>
            <span className="max-w-full truncate text-2xs text-muted-foreground">
              {row.env.lane}
            </span>
          </button>
          <div
            role="img"
            aria-label={`${row.env.name}: ${row.total} deployments in 30 days, ${row.bad} failed or rolled back`}
            className="flex h-7 items-end gap-px border-b border-border/70"
          >
            {row.days.map((day) => {
              const n = day.ok + day.bad
              return (
                <Tooltip key={day.date}>
                  <TooltipTrigger
                    render={
                      <span className="flex h-full min-w-0 flex-1 flex-col justify-end" />
                    }
                  >
                    {day.bad > 0 && (
                      <span
                        className="mb-px rounded-t-[2px] bg-destructive"
                        style={{ height: `${(day.bad / max) * 100}%` }}
                      />
                    )}
                    {day.ok > 0 && (
                      <span
                        className={cn(
                          "bg-foreground/45",
                          day.bad === 0 && "rounded-t-[2px]"
                        )}
                        style={{ height: `${(day.ok / max) * 100}%` }}
                      />
                    )}
                  </TooltipTrigger>
                  <TooltipContent>
                    {day.date}: {n} deployment{n === 1 ? "" : "s"}
                    {day.bad > 0 && `, ${day.bad} failed or rolled back`}
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
          <div className="flex flex-col items-end leading-tight">
            <span className="text-sm font-medium tabular-nums">
              {row.perWeek}
              <span className="text-2xs font-normal text-muted-foreground">
                {" "}
                /wk
              </span>
            </span>
            <span
              className={cn(
                "text-2xs tabular-nums",
                row.successRate !== null && row.successRate < 90
                  ? "text-danger-text"
                  : "text-muted-foreground"
              )}
            >
              {row.successRate === null ? "no data" : `${row.successRate}% ok`}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}
