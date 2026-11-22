"use client"

import * as React from "react"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import {
  CheckCheckIcon,
  FlaskConicalIcon,
  MoreHorizontalIcon,
  PanelRightOpenIcon,
  ShieldOffIcon,
  ShieldPlusIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  DataTable,
  DataTableColumnHeader,
  NumericCell,
  actionsColumnMeta,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { getPipeline, type FlakyTest } from "@/lib/data/cicd"
import { formatMs } from "@/lib/format"
import { getUser } from "@/lib/data/users"
import { OutcomeStrip, TimeAgo } from "@/features/cicd/kit"

import { assignOwner } from "./actions"
import { OwnerPicker } from "./owner-picker"
import { repoName } from "./selectors"

export interface FlakyRowActions {
  onOpen: (id: string) => void
  onQuarantine: (t: FlakyTest) => void
  onUnquarantine: (t: FlakyTest) => void
  onFix: (t: FlakyTest) => void
}

export function changeOwner(test: FlakyTest, userId: string) {
  if (assignOwner(test.id, userId))
    toast.success(`Assigned to ${getUser(userId)?.name ?? userId}`, {
      description: test.name,
    })
}

/** Flake rate as a number over a hairline scaled to 25%. */
export function FlakeRate({ pct, muted }: { pct: number; muted?: boolean }) {
  const tone =
    pct >= 10 ? "bg-destructive" : pct >= 5 ? "bg-warning" : "bg-foreground/40"
  return (
    <div className="flex w-16 flex-col gap-1">
      <span
        className={cn(
          "text-sm font-medium tabular-nums",
          muted && "text-muted-foreground"
        )}
      >
        {pct.toFixed(1)}%
      </span>
      <span aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
        <span
          className={cn(
            "block h-full rounded-full",
            muted ? "bg-foreground/25" : tone
          )}
          style={{ width: `${Math.min(100, (pct / 25) * 100)}%` }}
        />
      </span>
    </div>
  )
}

/**
 * Row actions reach the cells through context so the column definitions can
 * live at module scope. Columns rebuilt on every render would remount their
 * cells each engine tick and close any open menu or picker.
 */
const ActionsContext = React.createContext<FlakyRowActions | null>(null)

function RowMenu({ test: t }: { test: FlakyTest }) {
  const actions = React.use(ActionsContext)
  if (!actions) return null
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
              aria-label={`Actions for ${t.name}`}
              className="text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => actions.onOpen(t.id)}>
            <PanelRightOpenIcon /> Open details
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {t.quarantined ? (
            <DropdownMenuItem onClick={() => actions.onUnquarantine(t)}>
              <ShieldPlusIcon /> Return to gating…
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => actions.onQuarantine(t)}>
              <ShieldOffIcon /> Quarantine…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => actions.onFix(t)}>
            <CheckCheckIcon /> Mark fixed…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}

const col = createColumnHelper<DataTableFeatures, FlakyTest>()

const columns = col.columns([
  col.accessor("name", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Test" />
    ),
    cell: ({ row }) => {
      const t = row.original
      return (
        <div className="w-64 min-w-0 leading-tight xl:w-72 2xl:w-96">
          <p className="flex min-w-0 items-center gap-1.5">
            <span
              title={t.name}
              className="truncate font-mono text-xs font-medium text-foreground"
            >
              {t.name}
            </span>
            {t.quarantined && <StateBadge state="Quarantined" size="sm" />}
          </p>
          <p
            title={t.file}
            className="mt-1 truncate text-2xs text-muted-foreground"
          >
            <span className="font-medium">{t.suite}</span> ·{" "}
            <span className="font-mono">{t.file}</span>
          </p>
        </div>
      )
    },
    enableHiding: false,
    meta: { width: "w-72", label: "Test", skeleton: "w-56" },
  }),
  col.accessor("pipelineId", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Pipeline" />
    ),
    cell: ({ getValue }) => (
      <Link
        href={`/cicd/pipelines/${getValue()}`}
        onClick={(e) => e.stopPropagation()}
        className="block truncate rounded-sm text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {getPipeline(getValue())?.name ?? getValue()}
      </Link>
    ),
    sortFn: (a, b) =>
      (getPipeline(a.original.pipelineId)?.name ?? "").localeCompare(
        getPipeline(b.original.pipelineId)?.name ?? ""
      ),
    meta: { width: "w-36 max-w-36", label: "Pipeline", skeleton: "w-24" },
  }),
  col.accessor("flakeRatePct", {
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Flake rate"
        hint="Share of the last 30 days of executions that failed or passed only on a retry. The bar is scaled to 25%."
      />
    ),
    cell: ({ row }) => (
      <FlakeRate
        pct={row.original.flakeRatePct}
        muted={row.original.quarantined}
      />
    ),
    meta: { width: "w-24", label: "Flake rate", skeleton: "w-14" },
  }),
  col.accessor((t) => t.outcomes.filter((o) => o !== "pass").length, {
    id: "outcomes",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title="Last 30 executions"
        hint="Oldest on the left. Green passed, red failed, notched amber passed on a retry, grey stub skipped under quarantine."
      />
    ),
    cell: ({ row }) => (
      <OutcomeStrip outcomes={row.original.outcomes} size="sm" />
    ),
    meta: { width: "w-44", label: "Last 30 executions", skeleton: "w-40" },
  }),
  col.accessor("lastFailed", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Last failed" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-col gap-0.5 text-xs">
        <TimeAgo iso={row.original.lastFailed} />
        <span className="text-2xs text-muted-foreground">
          first seen <TimeAgo iso={row.original.firstSeen} />
        </span>
      </div>
    ),
    meta: { width: "w-32", label: "Last failed", skeleton: "w-20" },
  }),
  col.accessor("ownerId", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Owner" />
    ),
    cell: ({ row }) => {
      const t = row.original
      return (
        <span
          role="presentation"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <OwnerPicker value={t.ownerId} onChange={(id) => changeOwner(t, id)}>
            <button
              type="button"
              aria-label={`Owner: ${getUser(t.ownerId)?.name ?? "unassigned"}. Change owner of ${t.name}`}
              className="-mx-1.5 inline-flex max-w-full items-center rounded-md px-1.5 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:bg-muted"
            >
              <UserChip userId={t.ownerId} size="xs" className="text-xs" />
            </button>
          </OwnerPicker>
        </span>
      )
    },
    sortFn: (a, b) =>
      (getUser(a.original.ownerId)?.name ?? "").localeCompare(
        getUser(b.original.ownerId)?.name ?? ""
      ),
    meta: { width: "w-40 max-w-40", label: "Owner", skeleton: "w-24" },
  }),
  col.accessor("avgDurationMs", {
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Avg" />
    ),
    cell: ({ getValue }) => (
      <NumericCell value={getValue()} format={formatMs} muted />
    ),
    meta: {
      width: "w-20",
      label: "Avg duration",
      numeric: true,
      skeleton: "w-10",
    },
  }),
  col.display({
    id: "actions",
    cell: ({ row }) => <RowMenu test={row.original} />,
    enableSorting: false,
    enableHiding: false,
    meta: actionsColumnMeta,
  }),
])

function buildFacets(tests: FlakyTest[]): FacetDef<FlakyTest>[] {
  const unique = (ids: string[]) => [...new Set(ids)]
  return [
    {
      id: "state",
      title: "State",
      options: [
        { value: "gating", label: "Gating" },
        { value: "quarantined", label: "Quarantined" },
      ],
      getValue: (t) => (t.quarantined ? "quarantined" : "gating"),
    },
    {
      id: "repo",
      title: "Repository",
      options: unique(tests.map((t) => t.repoId))
        .map((id) => ({ value: id, label: repoName(id) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      getValue: (t) => t.repoId,
    },
    {
      id: "pipeline",
      title: "Pipeline",
      options: unique(tests.map((t) => t.pipelineId))
        .map((id) => ({ value: id, label: getPipeline(id)?.name ?? id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      getValue: (t) => t.pipelineId,
    },
    {
      id: "owner",
      title: "Owner",
      options: unique(tests.map((t) => t.ownerId))
        .map((id) => ({ value: id, label: getUser(id)?.name ?? id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      getValue: (t) => t.ownerId,
    },
  ]
}

export function FlakyTable({
  tests,
  actions,
  initialFacets,
  initialSearch,
}: {
  tests: FlakyTest[]
  actions: FlakyRowActions
  initialFacets?: Record<string, string[]>
  initialSearch?: string
}) {
  return (
    <ActionsContext value={actions}>
      <DataTable
        columns={columns}
        data={tests}
        getRowId={(t) => t.id}
        getSearchText={(t) =>
          `${t.id} ${t.name} ${t.suite} ${t.file} ${getPipeline(t.pipelineId)?.name ?? ""} ${repoName(t.repoId)} ${getUser(t.ownerId)?.name ?? ""}`
        }
        searchPlaceholder="Search test, file or owner…"
        initialSearch={initialSearch}
        facets={buildFacets(tests)}
        initialFacets={initialFacets}
        initialSorting={[{ id: "flakeRatePct", desc: true }]}
        onRowClick={(t) => actions.onOpen(t.id)}
        totalLabel="flaky tests"
        caption="Flaky tests with pipeline, flake rate, last 30 outcomes, last failure, owner and average duration"
        selectionLabel={(n) => (n === 1 ? "test" : "tests")}
        emptyTitle="No flaky tests"
        emptyMessage="Every test on the list has been marked fixed. A test returns here when it passes only on a retry again."
        emptyIcon={<FlaskConicalIcon />}
      />
    </ActionsContext>
  )
}
