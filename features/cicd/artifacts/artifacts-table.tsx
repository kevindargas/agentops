"use client"

import * as React from "react"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import {
  ArchiveRestoreIcon,
  MoreHorizontalIcon,
  PackageSearchIcon,
  ShieldBanIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react"

import {
  DataTable,
  DataTableColumnHeader,
  EmptyValue,
  NumericCell,
  actionsColumnMeta,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  getPipeline,
  getRepository,
  openVulnerabilityCounts,
  type Artifact,
  type CicdEnvironment,
  type PipelineRun,
} from "@/lib/data/cicd"
import { formatBytes, formatNumber } from "@/lib/format"
import {
  EnvChip,
  MonoTag,
  RunStatusIcon,
  TimeAgo,
  shortDigest,
} from "@/features/cicd/kit"

import {
  artifactChannel,
  artifactRegistry,
  artifactShortName,
  artifactTypes,
} from "./selectors"
import {
  ArtifactTypeIcon,
  QuarantineBadge,
  SupplyChainCell,
  VulnerabilityCell,
} from "./shared"

export interface ArtifactRowActions {
  onOpen: (id: string, view?: string) => void
  onQuarantine: (a: Artifact) => void
  onRelease: (a: Artifact) => void
  onDelete: (a: Artifact) => void
}

const col = createColumnHelper<DataTableFeatures, Artifact>()

const severityRank = (a: Artifact) => {
  const c = openVulnerabilityCounts(a)
  return c.Critical * 1_000_000 + c.High * 10_000 + c.Medium * 100 + c.Low
}

interface TableContext {
  envById: Map<string, CicdEnvironment>
  runById: Map<string, PipelineRun>
  frozenEnvIds: Set<string>
  actions: ArtifactRowActions
}

/**
 * Live lookups and row actions reach the cells through context so the column
 * definitions can live at module scope. Columns rebuilt on every render would
 * remount their cells each engine tick and close any open row menu.
 */
const TableCtx = React.createContext<TableContext | null>(null)

function RunningInCell({ artifact }: { artifact: Artifact }) {
  const ctx = React.use(TableCtx)
  const ids = artifact.deployedEnvIds
  if (!ctx || ids.length === 0) return <EmptyValue />
  const { envById, frozenEnvIds } = ctx
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      {ids.slice(0, 2).map((id) => {
        const env = envById.get(id)
        return env ? (
          <EnvChip
            key={id}
            size="sm"
            name={env.name.replace(/^.* · /, "")}
            tier={env.tier}
            locked={Boolean(env.lock)}
            frozen={frozenEnvIds.has(id)}
          />
        ) : null
      })}
      {ids.length > 2 && (
        <span
          title={ids
            .slice(2)
            .map((id) => envById.get(id)?.name ?? id)
            .join(", ")}
          className="text-2xs text-muted-foreground tabular-nums"
        >
          +{ids.length - 2}
        </span>
      )}
    </span>
  )
}

function BuiltCell({ artifact: a }: { artifact: Artifact }) {
  const run = React.use(TableCtx)?.runById.get(a.runId)
  const pipeline = getPipeline(a.pipelineId)
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Link
        href={`/cicd/runs/${a.runId}`}
        onClick={(e) => e.stopPropagation()}
        title={`${pipeline?.name ?? a.pipelineId}${run ? ` #${run.number}` : ""}`}
        className="inline-flex max-w-full items-center gap-1.5 rounded-sm text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {run && <RunStatusIcon status={run.status} className="size-3.5" />}
        <span className="font-mono">{run ? `#${run.number}` : a.runId}</span>
      </Link>
      <TimeAgo iso={a.createdAt} className="text-2xs text-muted-foreground" />
    </div>
  )
}

function RowMenu({ artifact: a }: { artifact: Artifact }) {
  const actions = React.use(TableCtx)?.actions
  if (!actions) return null
  const deployed = a.deployedEnvIds.length > 0
  return (
    <span
      role="presentation"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${artifactShortName(a.name)} ${a.version}`}
              className="text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => actions.onOpen(a.id)}>
            <PackageSearchIcon /> Open details
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => actions.onOpen(a.id, "vulnerabilities")}
          >
            <ShieldCheckIcon /> Review findings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {a.quarantined ? (
            <DropdownMenuItem onClick={() => actions.onRelease(a)}>
              <ArchiveRestoreIcon /> Release quarantine
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => actions.onQuarantine(a)}>
              <ShieldBanIcon /> Quarantine…
            </DropdownMenuItem>
          )}
          {deployed ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuItem
                    variant="destructive"
                    aria-disabled
                    className="opacity-50"
                    closeOnClick={false}
                  />
                }
              >
                <Trash2Icon /> Delete…
              </TooltipTrigger>
              <TooltipContent side="left">
                Running in {a.deployedEnvIds.length}{" "}
                {a.deployedEnvIds.length === 1 ? "environment" : "environments"}
                . Roll those forward first.
              </TooltipContent>
            </Tooltip>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => actions.onDelete(a)}
            >
              <Trash2Icon /> Delete…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}

const columns = col.columns([
  col.accessor("name", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Artifact" />
    ),
    cell: ({ row }) => {
      const a = row.original
      return (
        <div className="flex w-60 min-w-0 items-center gap-2.5 2xl:w-72">
          <ArtifactTypeIcon type={a.type} />
          <div className="min-w-0 leading-tight">
            <p className="flex min-w-0 items-center gap-1.5">
              <span
                title={a.name}
                className="truncate font-medium text-foreground"
              >
                {artifactShortName(a.name)}
              </span>
              {a.quarantined && <QuarantineBadge />}
            </p>
            <p className="mt-0.5 truncate font-mono text-2xs text-muted-foreground">
              {artifactRegistry(a.name) ?? a.type}
              <span className="font-sans"> · {formatBytes(a.sizeBytes)}</span>
            </p>
          </div>
        </div>
      )
    },
    sortFn: (a, b) =>
      artifactShortName(a.original.name).localeCompare(
        artifactShortName(b.original.name)
      ),
    enableHiding: false,
    meta: { width: "w-64", label: "Artifact", skeleton: "w-40" },
  }),
  col.accessor("version", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Version" />
    ),
    cell: ({ row }) => {
      const a = row.original
      const extra = a.tags.filter(
        (t) => t !== a.version && !a.sha.startsWith(t)
      )
      return (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <span className="inline-flex max-w-full items-center gap-1">
            <MonoTag value={a.version} variant="outline" />
            {extra.slice(0, 1).map((t) => (
              <MonoTag key={t} value={t} />
            ))}
            {extra.length > 1 && (
              <span
                title={extra.slice(1).join(", ")}
                className="text-2xs text-muted-foreground tabular-nums"
              >
                +{extra.length - 1}
              </span>
            )}
          </span>
          <MonoTag
            value={shortDigest(a.digest)}
            copyValue={a.digest}
            copyable
            className="h-4.5 bg-transparent px-0 text-2xs text-muted-foreground"
          />
        </div>
      )
    },
    meta: { width: "w-44", label: "Version and digest", skeleton: "w-28" },
  }),
  col.accessor((a) => (a.signed ? 1 : 0) * 10 + a.slsaLevel, {
    id: "supplyChain",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Supply chain"
        hint="Whether the artifact carries a verified signature, and its SLSA build level (0 to 3). Staging and production require a signature and level 2."
      />
    ),
    cell: ({ row }) => <SupplyChainCell artifact={row.original} />,
    meta: { width: "w-36", label: "Supply chain", skeleton: "w-28" },
  }),
  col.accessor(severityRank, {
    id: "vulnerabilities",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Open findings"
        hint="Open vulnerabilities from the last scan by severity. Accepted risks and fixed findings are not counted."
      />
    ),
    cell: ({ row }) => <VulnerabilityCell artifact={row.original} />,
    meta: { width: "w-36", label: "Open findings", skeleton: "w-28" },
  }),
  col.accessor((a) => a.deployedEnvIds.length, {
    id: "deployed",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Running in" />
    ),
    cell: ({ row }) => <RunningInCell artifact={row.original} />,
    meta: { width: "w-48", label: "Running in", skeleton: "w-28" },
  }),
  col.accessor("createdAt", {
    id: "built",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Built" />
    ),
    cell: ({ row }) => <BuiltCell artifact={row.original} />,
    sortFn: (a, b) => a.original.createdAt.localeCompare(b.original.createdAt),
    meta: { width: "w-32", label: "Built", skeleton: "w-28" },
  }),
  col.accessor("sizeBytes", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Size" />
    ),
    cell: ({ getValue }) => (
      <NumericCell value={getValue()} format={formatBytes} muted />
    ),
    meta: { width: "w-24", label: "Size", numeric: true, skeleton: "w-14" },
  }),
  col.accessor("pulls30d", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Pulls · 30d" />
    ),
    cell: ({ getValue }) => <NumericCell value={getValue()} muted />,
    meta: {
      width: "w-28",
      label: "Pulls · 30d",
      numeric: true,
      skeleton: "w-10",
    },
  }),
  col.display({
    id: "actions",
    cell: ({ row }) => <RowMenu artifact={row.original} />,
    enableSorting: false,
    enableHiding: false,
    meta: actionsColumnMeta,
  }),
])

function buildFacets(
  list: Artifact[],
  envs: CicdEnvironment[]
): FacetDef<Artifact>[] {
  const repoIds = [...new Set(list.map((a) => a.repoId))]
  return [
    {
      id: "type",
      title: "Type",
      options: artifactTypes.map((t) => ({ value: t, label: t })),
      getValue: (a) => a.type,
    },
    {
      id: "repo",
      title: "Repository",
      options: repoIds
        .map((id) => ({ value: id, label: getRepository(id)?.name ?? id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      getValue: (a) => a.repoId,
    },
    {
      id: "channel",
      title: "Channel",
      options: ["Release", "Main build"].map((c) => ({ value: c, label: c })),
      getValue: artifactChannel,
    },
    {
      id: "trust",
      title: "Trust",
      options: [
        { value: "signed", label: "Signed" },
        { value: "unsigned", label: "Unsigned" },
        { value: "slsa-low", label: "Below SLSA 2" },
        { value: "quarantined", label: "Quarantined" },
      ],
      getValue: (a) => [
        a.signed ? "signed" : "unsigned",
        ...(a.slsaLevel < 2 ? ["slsa-low"] : []),
        ...(a.quarantined ? ["quarantined"] : []),
      ],
    },
    {
      id: "findings",
      title: "Findings",
      options: [
        { value: "critical", label: "Has open critical" },
        { value: "high", label: "Has open high" },
        { value: "fixable", label: "Fix available" },
        { value: "clean", label: "No open findings" },
      ],
      getValue: (a) => {
        const c = openVulnerabilityCounts(a)
        const open = a.vulnerabilities.filter((v) => v.status === "Open")
        return [
          ...(c.Critical > 0 ? ["critical"] : []),
          ...(c.High > 0 ? ["high"] : []),
          ...(open.some((v) => v.fixedVersion) ? ["fixable"] : []),
          ...(open.length === 0 ? ["clean"] : []),
        ]
      },
    },
    {
      id: "env",
      title: "Running in",
      options: [
        ...envs.map((e) => ({ value: e.id, label: e.name })),
        { value: "none", label: "Not deployed" },
      ],
      getValue: (a) => (a.deployedEnvIds.length ? a.deployedEnvIds : ["none"]),
    },
  ]
}

export function ArtifactsTable({
  artifacts,
  environments,
  runs,
  frozenEnvIds,
  initialFacets,
  initialSearch,
  actions,
  toolbar,
}: {
  artifacts: Artifact[]
  environments: CicdEnvironment[]
  runs: PipelineRun[]
  frozenEnvIds: Set<string>
  initialFacets?: Record<string, string[]>
  initialSearch?: string
  actions: ArtifactRowActions
  toolbar?: React.ReactNode
}) {
  const ctx: TableContext = {
    envById: new Map(environments.map((e) => [e.id, e])),
    runById: new Map(runs.map((r) => [r.id, r])),
    frozenEnvIds,
    actions,
  }
  return (
    <TableCtx value={ctx}>
      <DataTable
        columns={columns}
        data={artifacts}
        getRowId={(a) => a.id}
        getSearchText={(a) =>
          `${a.id} ${a.name} ${a.version} ${a.tags.join(" ")} ${a.digest} ${a.sha} ${a.type} ${getRepository(a.repoId)?.name ?? ""} ${a.vulnerabilities.map((v) => `${v.id} ${v.package}`).join(" ")}`
        }
        searchPlaceholder="Search name, tag, digest or CVE…"
        initialSearch={initialSearch}
        facets={buildFacets(artifacts, environments)}
        initialFacets={initialFacets}
        initialSorting={[{ id: "built", desc: true }]}
        initialColumnVisibility={{ pulls30d: false, sizeBytes: false }}
        onRowClick={(a) => actions.onOpen(a.id)}
        toolbar={toolbar}
        totalLabel="artifacts"
        caption="Artifacts with version, digest, signature and provenance, open findings, environments and the run that built them"
        selectionLabel={(n) => (n === 1 ? "artifact" : "artifacts")}
        emptyTitle="The registry is empty"
        emptyMessage="Artifacts appear here when a pipeline's publish job pushes an image, package or model bundle."
        emptyIcon={<PackageSearchIcon />}
        emptyAction={
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/cicd/pipelines" />}
          >
            Go to pipelines
          </Button>
        }
      />
    </TableCtx>
  )
}

/** Compact number for the pulls line in tooltips and tiles. */
export const formatPulls = (n: number) => formatNumber(n, true)
