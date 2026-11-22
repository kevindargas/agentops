"use client"

import { useUrlParam, useUrlSearch } from "../use-url-state"
import { pipelineHealthRank } from "@/lib/data/cicd"
import * as React from "react"
import {
  FilterXIcon,
  LayoutGridIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react"

import {
  DataTableFacetedFilter,
  type FacetOption,
} from "@/components/data-table"
import { EmptyState } from "@/components/shared/empty-state"
import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  activeRuns,
  pipelineKinds,
  pipelineStats,
  runTotals,
  type PipelineHealth,
} from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"
import { formatSeconds } from "../kit"
import { pipelineStore, repoStore, runStore } from "../store"
import { NewPipelineSheet } from "./new-pipeline-sheet"
import { PausePipelineDialog } from "./pause-dialog"
import { PipelineCards } from "./pipeline-cards"
import { PipelineTable } from "./pipeline-table"
import {
  PipelineActionsContext,
  type PipelineListActions,
  type PipelineRow,
} from "./row"
import { RunPipelineDialog } from "./run-pipeline-dialog"
import { ownRuns } from "./selectors"

const healthOrder: PipelineHealth[] = [
  "Failing",
  "Degraded",
  "Healthy",
  "Paused",
  "No runs",
]

type FacetId = "kind" | "repo" | "health" | "owner"

const facetValue: Record<FacetId, (row: PipelineRow) => string> = {
  kind: (r) => r.pipeline.kind,
  repo: (r) => r.pipeline.repoId,
  health: (r) => r.stats.health,
  owner: (r) => r.pipeline.ownerId,
}

/**
 * Pipelines list. Reads `?view=grid` (health cards instead of the table),
 * `?new=1` (create flow) and `?health=`, `?kind=`, `?repo=`, `?owner=`
 * (preselected facets, comma separated).
 */
export function PipelinesView() {
  const pipelines = pipelineStore.use()
  const repos = repoStore.use()
  const runs = runStore.use()
  const params = useUrlSearch()
  const [view, setView] = useUrlParam("view")
  const [creating, setCreating] = useUrlParam("new")
  const grid = view === "grid"

  const [search, setSearch] = React.useState(() => params.get("q") ?? "")
  const [facets, setFacets] = React.useState<Record<FacetId, Set<string>>>(
    () => {
      const read = (key: string) =>
        new Set((params.get(key) ?? "").split(",").filter(Boolean))
      return {
        kind: read("kind"),
        repo: read("repo"),
        health: read("health"),
        owner: read("owner"),
      }
    }
  )
  const [runTarget, setRunTarget] = React.useState<string | null>(null)
  const [pauseTarget, setPauseTarget] = React.useState<string | null>(null)
  const searchRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target?.closest("input,textarea,select,[contenteditable],[role=dialog]")
      )
        return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const rows: PipelineRow[] = React.useMemo(
    () =>
      pipelines.map((pipeline) => ({
        pipeline,
        repo: repos.find((r) => r.id === pipeline.repoId),
        stats: pipelineStats(pipeline, runs),
        runs: ownRuns(pipeline.id, runs),
      })),
    [pipelines, repos, runs]
  )

  const query = search.trim().toLowerCase()
  const searched = query
    ? rows.filter((r) =>
        `${r.pipeline.name} ${r.pipeline.id} ${r.repo?.fullName ?? ""} ${r.pipeline.kind} ${r.pipeline.file} ${getUser(r.pipeline.ownerId)?.name ?? ""}`
          .toLowerCase()
          .includes(query)
      )
    : rows
  const passes = (row: PipelineRow, skip?: FacetId) =>
    (Object.keys(facets) as FacetId[]).every(
      (id) =>
        id === skip || !facets[id].size || facets[id].has(facetValue[id](row))
    )
  const visible = searched.filter((r) => passes(r))
  const countsFor = (id: FacetId) => {
    const counts = new Map<string, number>()
    for (const row of searched) {
      if (!passes(row, id)) continue
      const value = facetValue[id](row)
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    return counts
  }
  const isFiltered =
    Boolean(query) || Object.values(facets).some((set) => set.size > 0)
  const clearFilters = () => {
    setSearch("")
    setFacets({
      kind: new Set(),
      repo: new Set(),
      health: new Set(),
      owner: new Set(),
    })
  }

  const facetDefs: { id: FacetId; title: string; options: FacetOption[] }[] = [
    {
      id: "health",
      title: "Health",
      options: healthOrder.map((h) => ({ value: h, label: h })),
    },
    {
      id: "kind",
      title: "Kind",
      options: pipelineKinds.map((k) => ({ value: k, label: k })),
    },
    {
      id: "repo",
      title: "Repository",
      options: repos
        .filter((r) => rows.some((row) => row.pipeline.repoId === r.id))
        .map((r) => ({ value: r.id, label: r.name })),
    },
    {
      id: "owner",
      title: "Owner",
      options: [...new Set(rows.map((r) => r.pipeline.ownerId))].map((id) => ({
        value: id,
        label: getUser(id)?.name ?? id,
      })),
    },
  ]

  const actions = React.useMemo<PipelineListActions>(
    () => ({ run: setRunTarget, pause: setPauseTarget }),
    []
  )

  // Stat row: recounted from the same stores as the list.
  const totals = runTotals(runs, 7)
  const active = activeRuns(runs)
  const running = active.filter((r) => r.status === "Running").length
  const queued = active.filter((r) => r.status === "Queued").length
  const waiting = active.filter((r) => r.status === "Waiting approval").length
  const paused = rows.filter((r) => !r.pipeline.enabled).length
  const failing = rows.filter((r) => r.stats.health === "Failing").length
  const degraded = rows.filter((r) => r.stats.health === "Degraded").length

  const newButton = (
    <Button size="sm" onClick={() => setCreating("1")}>
      <PlusIcon /> New pipeline
    </Button>
  )
  const clearButton = (
    <Button variant="outline" size="sm" onClick={clearFilters}>
      <FilterXIcon /> Clear filters
    </Button>
  )
  const sortedForGrid = [...visible].sort(
    (a, b) =>
      pipelineHealthRank[a.stats.health] - pipelineHealthRank[b.stats.health] ||
      a.pipeline.name.localeCompare(b.pipeline.name)
  )

  return (
    <PipelineActionsContext.Provider value={actions}>
      <StatGrid columns={5}>
        <StatCard
          label="Pipelines"
          value={rows.length}
          hint={
            paused
              ? `${rows.length - paused} enabled · ${paused} paused`
              : "All enabled"
          }
        />
        <StatCard
          label="In flight"
          value={active.length}
          href="/cicd/runs?status=Running"
          hint={
            active.length
              ? `${running} running · ${queued} queued · ${waiting} waiting`
              : "Nothing is running"
          }
        />
        <StatCard
          label="Success rate · 7d"
          value={Math.round(totals.successRate.current)}
          unit="%"
          delta={totals.successRate.delta}
          deltaUnit="pt"
          deltaLabel="vs previous 7 days"
        />
        <StatCard
          label="Median duration · 7d"
          value={formatSeconds(totals.medianDurationSec.current)}
          delta={totals.medianDurationSec.deltaPct ?? undefined}
          upIsGood={false}
          deltaLabel="vs previous 7 days"
        />
        <StatCard
          className="max-lg:col-span-2"
          label="Need attention"
          value={failing + degraded}
          hint={
            failing + degraded
              ? `${failing} failing · ${degraded} degraded`
              : "Every pipeline is healthy"
          }
        />
      </StatGrid>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="h-8 w-full sm:w-64">
            <InputGroupAddon>
              <SearchIcon className="size-4 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pipelines…"
              aria-label="Search pipelines"
              className="text-sm"
            />
            <InputGroupAddon align="inline-end">
              {search ? (
                <InputGroupButton
                  size="icon-xs"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <XIcon />
                </InputGroupButton>
              ) : (
                <Kbd className="hidden sm:inline-flex">/</Kbd>
              )}
            </InputGroupAddon>
          </InputGroup>
          {facetDefs.map((f) => (
            <DataTableFacetedFilter
              key={f.id}
              title={f.title}
              options={f.options}
              counts={countsFor(f.id)}
              selected={facets[f.id]}
              onChange={(next) => setFacets((s) => ({ ...s, [f.id]: next }))}
            />
          ))}
          {isFiltered && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Reset <XIcon />
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <ToggleGroup
              className="hidden sm:flex"
              value={[grid ? "grid" : "table"]}
              onValueChange={(v) =>
                v[0] && setView(v[0] === "grid" ? "grid" : null)
              }
              aria-label="View"
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="table" aria-label="Table view">
                <ListIcon />
              </ToggleGroupItem>
              <ToggleGroupItem value="grid" aria-label="Grid view">
                <LayoutGridIcon />
              </ToggleGroupItem>
            </ToggleGroup>
            {newButton}
          </div>
        </div>

        {/* Phones always get the cards: the table needs the width. */}
        <div className={grid ? undefined : "sm:hidden"}>
          {visible.length ? (
            <div className="flex flex-col gap-3">
              <PipelineCards rows={sortedForGrid} />
              <p className="text-xs text-muted-foreground tabular-nums">
                {visible.length} of {rows.length} pipelines, worst health first
              </p>
            </div>
          ) : (
            <EmptyState
              icon={isFiltered ? <FilterXIcon /> : <WorkflowIcon />}
              title={
                isFiltered
                  ? "No pipeline matches these filters"
                  : "No pipelines yet"
              }
              description={
                isFiltered
                  ? "Change the search or clear a filter to see more."
                  : "Create one from a template to build, test and deploy a repository."
              }
              action={isFiltered ? clearButton : newButton}
            />
          )}
        </div>
        {!grid && (
          <div className="hidden sm:block">
            <PipelineTable
              rows={visible}
              filtered={isFiltered}
              onClear={clearButton}
              emptyAction={newButton}
            />
          </div>
        )}
      </div>

      <RunPipelineDialog
        pipelineId={runTarget}
        onClose={() => setRunTarget(null)}
      />
      <PausePipelineDialog
        pipelineId={pauseTarget}
        onClose={() => setPauseTarget(null)}
      />
      <NewPipelineSheet
        open={creating === "1"}
        onOpenChange={(open) => setCreating(open ? "1" : null)}
      />
    </PipelineActionsContext.Provider>
  )
}
