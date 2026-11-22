"use client"

import { setUrlParams, useUrlSearch } from "../use-url-state"
import { waitingGate } from "@/lib/data/cicd"
import { DAY_MS } from "../kit/format"
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { cn } from "cn"
import {
  BanIcon,
  CircleXIcon,
  ListIcon,
  PlayCircleIcon,
  RotateCwIcon,
  ShieldAlertIcon,
  ShieldQuestionIcon,
  UserIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react"

import { DataTable } from "@/components/data-table"
import { CountPill } from "@/components/shared/count-pill"
import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  getPipeline,
  isRunActive,
  runJobs,
  runTimeAt,
  successRate,
  type PipelineRun,
} from "@/lib/data/cicd"
import { clock } from "@/lib/data/seed"
import { currentUser } from "@/lib/data/users"

import { DurationText, LiveDot, LiveDuration } from "../kit"
import { gateStore, pipelineStore, runStore } from "../store"
import {
  cancelManyWithToast,
  cancelRunWithToast,
  rerunManyWithToast,
  rerunWithToast,
  runLabel,
} from "./run-actions"
import { buildRunColumns, buildRunFacets } from "./runs-columns"
import { isRunMine } from "./selectors"

const views = [
  { id: "all", label: "All runs", icon: ListIcon },
  { id: "running", label: "In flight", icon: PlayCircleIcon },
  { id: "failed", label: "Failed", icon: CircleXIcon },
  { id: "waiting", label: "Waiting approval", icon: ShieldQuestionIcon },
  { id: "mine", label: "Mine", icon: UserIcon },
] as const

type ViewId = (typeof views)[number]["id"]

const viewFilter: Record<ViewId, (run: PipelineRun) => boolean> = {
  all: () => true,
  running: (r) => r.status === "Running" || r.status === "Queued",
  failed: (r) => r.status === "Failed",
  waiting: (r) => r.status === "Waiting approval",
  mine: (r) => isRunMine(r, currentUser.id),
}

const viewEmpty: Record<ViewId, { title: string; message: string }> = {
  all: {
    title: "No runs yet",
    message: "Runs appear here as soon as a pipeline is triggered.",
  },
  running: {
    title: "Nothing in flight",
    message:
      "No run is queued or running right now. Start one with Run pipeline.",
  },
  failed: {
    title: "No failed runs",
    message: "Every run in the last 30 days finished green or was canceled.",
  },
  waiting: {
    title: "No approvals waiting",
    message: "No run is parked at a manual gate.",
  },
  mine: {
    title: "No runs of yours",
    message: "Runs you trigger or whose commit you authored show up here.",
  },
}

/** Facet deep links: `?status=Failed,Canceled&pipeline=pl-…`. */
const facetParams = ["status", "pipeline", "branch", "trigger", "category"]

function median(values: number[]) {
  if (!values.length) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

type Confirm =
  | { kind: "one"; run: PipelineRun }
  | { kind: "many"; runs: PipelineRun[]; clear: () => void }

/** Runs list: live stat row, saved views, faceted table with bulk actions. */
export function RunsView() {
  const router = useRouter()
  const params = useUrlSearch()
  const runs = runStore.use()
  const pipelines = pipelineStore.use()
  const [confirm, setConfirm] = React.useState<Confirm | null>(null)

  const viewParam = params.get("view")
  const view: ViewId = views.some((v) => v.id === viewParam)
    ? (viewParam as ViewId)
    : "all"

  const initialFacets: Record<string, string[]> = {}
  for (const key of facetParams) {
    const raw = params.get(key)
    if (raw) initialFacets[key] = raw.split(",").filter(Boolean)
  }
  const initialSearch = params.get("q") ?? ""
  const facetKey = facetParams.map((k) => params.get(k) ?? "").join("|")

  const counts = Object.fromEntries(
    views.map((v) => [v.id, runs.filter(viewFilter[v.id]).length])
  ) as Record<ViewId, number>
  // `?gate=<gate-id>`: runs a policy gate blocked (linked from Controls).
  const gateParam = params.get("gate")
  const gate = gateStore.use().find((g) => g.id === gateParam)
  const data = React.useMemo(() => {
    const inView = view === "all" ? runs : runs.filter(viewFilter[view])
    return gateParam
      ? inView.filter((r) => r.failure?.gateId === gateParam)
      : inView
  }, [runs, view, gateParam])

  // Branch options: most-used first, and stable while runs only change state.
  const branchKey = runs.length
  const branches = React.useMemo(() => {
    const tally = new Map<string, number>()
    for (const r of runStore.get())
      tally.set(r.branch, (tally.get(r.branch) ?? 0) + 1)
    return [...tally.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([b]) => b)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recount only when a run is added
  }, [branchKey])
  const facets = React.useMemo(
    () => buildRunFacets(pipelines, branches),
    [pipelines, branches]
  )

  const open = React.useCallback((href: string) => router.push(href), [router])
  const columns = React.useMemo(
    () =>
      buildRunColumns({
        onCancel: (run) => setConfirm({ kind: "one", run }),
        onRerun: (run, failedOnly) => rerunWithToast(run, { failedOnly, open }),
      }),
    [open, setConfirm]
  )

  /* ------------------------------ stat row ------------------------------ */
  const now = clock().getTime()
  const todayIso = new Date(now - DAY_MS).toISOString()
  const yesterdayIso = new Date(now - 2 * DAY_MS).toISOString()
  const today = runs.filter((r) => r.queuedAt >= todayIso)
  const yesterday = runs.filter(
    (r) => r.queuedAt >= yesterdayIso && r.queuedAt < todayIso
  )
  const running = runs.filter((r) => r.status === "Running")
  const queued = runs.filter((r) => r.status === "Queued")
  const waiting = runs.filter((r) => r.status === "Waiting approval")
  const jobsInFlight = running.reduce(
    (n, r) => n + runJobs(r).filter((j) => j.status === "Running").length,
    0
  )
  const medianQueue = median(
    today.filter((r) => r.startedAt).map((r) => r.queueSec)
  )
  const rateToday = successRate(today)
  const rateYesterday = successRate(yesterday)
  const failedToday = today.filter((r) => r.status === "Failed")
  const failedYesterday = yesterday.filter((r) => r.status === "Failed").length
  const categoryTally = new Map<string, number>()
  for (const r of failedToday)
    if (r.failure)
      categoryTally.set(
        r.failure.category,
        (categoryTally.get(r.failure.category) ?? 0) + 1
      )
  const topCategory = [...categoryTally.entries()].sort(
    (a, b) => b[1] - a[1]
  )[0]
  const oldestWaiting = waiting
    .map((r) => {
      const gate = waitingGate(r)
      return gate?.startOffsetSec !== undefined
        ? runTimeAt(r, gate.startOffsetSec)
        : undefined
    })
    .filter((iso): iso is string => Boolean(iso))
    .sort()[0]

  const confirmRuns =
    confirm?.kind === "one" ? [confirm.run] : (confirm?.runs ?? [])
  const confirmActive = confirmRuns.filter(isRunActive)
  const confirmJobs = confirmActive.reduce(
    (n, r) => n + runJobs(r).filter((j) => j.status === "Running").length,
    0
  )

  return (
    <>
      <StatGrid columns={5}>
        <StatCard
          label="Running now"
          value={running.length}
          href="/cicd/runs?view=running"
          hint={
            running.length
              ? `${jobsInFlight} ${jobsInFlight === 1 ? "job" : "jobs"} on runners`
              : "No run is executing"
          }
        />
        <StatCard
          label="Queued"
          value={queued.length}
          href="/cicd/runs?status=Queued"
          hint={
            medianQueue !== undefined ? (
              <span>
                Median wait today <DurationText seconds={medianQueue} />
              </span>
            ) : (
              "No run started today"
            )
          }
        />
        <StatCard
          label="Success rate · 24h"
          value={rateToday === null ? "n/a" : rateToday.toFixed(1)}
          unit={rateToday === null ? undefined : "%"}
          delta={
            rateToday !== null && rateYesterday !== null
              ? Math.round((rateToday - rateYesterday) * 10) / 10
              : undefined
          }
          deltaUnit="pt"
          deltaLabel="Last 24h vs the 24h before"
          hint={
            rateToday === null ? "No run finished in the last 24h" : undefined
          }
        />
        <StatCard
          label="Failed · 24h"
          value={failedToday.length}
          href="/cicd/runs?view=failed"
          delta={
            failedToday.length !== failedYesterday
              ? failedToday.length - failedYesterday
              : undefined
          }
          deltaUnit=""
          upIsGood={false}
          hint={
            topCategory
              ? `Mostly ${topCategory[0].toLowerCase()} (${topCategory[1]})`
              : "Nothing failed in the last 24h"
          }
          className={cn(failedToday.length > 0 && "ring-destructive/25")}
        />
        <StatCard
          label="Waiting approval"
          value={waiting.length}
          href="/cicd/runs?view=waiting"
          hint={
            oldestWaiting ? (
              <span>
                Oldest parked for <LiveDuration since={oldestWaiting} />
              </span>
            ) : (
              "No gate is waiting"
            )
          }
          className={cn(waiting.length > 0 && "ring-warning/40")}
        />
      </StatGrid>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Saved views"
            className="-mx-1 no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 py-0.5"
          >
            {views.map((v) => {
              const active = v.id === view
              const Icon = v.icon
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setUrlParams({ view: v.id === "all" ? null : v.id })
                  }
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  )}
                >
                  <Icon
                    className={cn("size-3.5", !active && "opacity-70")}
                    aria-hidden
                  />
                  {v.label}
                  <CountPill
                    count={counts[v.id]}
                    tone={
                      active
                        ? "inverse"
                        : v.id === "waiting" && counts.waiting > 0
                          ? "warning"
                          : "muted"
                    }
                  />
                </button>
              )
            })}
          </div>
          {running.length > 0 && (
            <LiveDot
              label={`${running.length} running`}
              className="hidden shrink-0 sm:inline-flex"
            />
          )}
        </div>

        {gateParam && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <ShieldAlertIcon
              className="size-4 shrink-0 text-danger-text"
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              Showing {data.length} {data.length === 1 ? "run" : "runs"} blocked
              by{" "}
              <Link
                href={`/cicd/controls?gate=${gateParam}`}
                className="font-medium underline underline-offset-4"
              >
                {gate?.name ?? gateParam}
              </Link>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setUrlParams({ gate: null })}
            >
              <XIcon /> Clear
            </Button>
          </div>
        )}

        <DataTable
          key={`${view}:${facetKey}:${initialSearch}`}
          columns={columns}
          data={data}
          getRowId={(r) => r.id}
          getSearchText={(r) =>
            `${r.id} #${r.number} ${getPipeline(r.pipelineId)?.name ?? ""} ${r.branch} ${r.commit.sha} ${r.commit.message} ${r.pullRequest?.title ?? ""} ${r.version ?? ""} ${r.status} ${r.failure?.category ?? ""}`
          }
          searchPlaceholder="Search runs, commits, branches…"
          initialSearch={initialSearch}
          facets={facets}
          initialFacets={initialFacets}
          initialColumnVisibility={{ queueSec: false, cost: false }}
          rowHref={(r) => `/cicd/runs/${r.id}`}
          totalLabel="runs"
          caption="Pipeline runs with status, stages, commit, branch, trigger, actor, duration and start time"
          selectionLabel={(n) => (n === 1 ? "run selected" : "runs selected")}
          emptyTitle={data.length ? undefined : viewEmpty[view].title}
          emptyMessage={data.length ? undefined : viewEmpty[view].message}
          emptyIcon={data.length ? undefined : <WorkflowIcon />}
          bulkActions={(rows, clear) => {
            const selected = rows.map((r) => r.original)
            const active = selected.filter(isRunActive).length
            const finished = selected.length - active
            return (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!finished}
                  title={
                    finished
                      ? undefined
                      : "Every selected run is still in flight"
                  }
                  onClick={() => {
                    rerunManyWithToast(selected)
                    clear()
                  }}
                >
                  <RotateCwIcon /> Re-run{finished ? ` ${finished}` : ""}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!active}
                  title={
                    active ? undefined : "Every selected run already finished"
                  }
                  className="text-danger-text hover:text-danger-text"
                  onClick={() =>
                    setConfirm({ kind: "many", runs: selected, clear })
                  }
                >
                  <BanIcon /> Cancel{active ? ` ${active}` : ""}
                </Button>
              </>
            )
          }}
        />
      </div>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "one"
                ? `Cancel ${runLabel(confirm.run)}?`
                : `Cancel ${confirmActive.length} ${confirmActive.length === 1 ? "run" : "runs"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmJobs > 0
                ? `${confirmJobs} running ${confirmJobs === 1 ? "job stops" : "jobs stop"} immediately and the runners are released. `
                : ""}
              Jobs that have not started are skipped, and a deployment waiting
              on an approval is canceled with the run. A canceled run cannot be
              resumed, only re-run from the start.
              {confirm?.kind === "many" &&
              confirmRuns.length > confirmActive.length
                ? ` ${confirmRuns.length - confirmActive.length} selected ${confirmRuns.length - confirmActive.length === 1 ? "run has" : "runs have"} already finished and will not change.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirm?.kind === "one") cancelRunWithToast(confirm.run)
                else if (confirm) {
                  cancelManyWithToast(confirm.runs)
                  confirm.clear()
                }
                setConfirm(null)
              }}
            >
              <BanIcon /> Cancel{" "}
              {confirmActive.length > 1
                ? `${confirmActive.length} runs`
                : "run"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
