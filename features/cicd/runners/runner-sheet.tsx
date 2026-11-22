"use client"

import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon, HistoryIcon, InfoIcon } from "lucide-react"

import { DetailList } from "@/components/shared/detail-list"
import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { auditHref } from "@/features/agentops/audit/audit-store"
import type { Runner, RunnerPool } from "@/lib/data/cicd"
import { formatDateTime } from "@/lib/format"

import {
  DurationText,
  JobStatusBadge,
  JobStatusIcon,
  LiveDuration,
  MonoTag,
  TimeAgo,
} from "../kit"
import { runStore } from "../store"
import {
  currentJobOf,
  displayStatus,
  fleetMetaStore,
  recentJobsFor,
} from "./fleet"
import { poolSpec } from "./pools-board"
import { runnerActions } from "./runner-actions"
import { VersionTag } from "./runners-table"

/** Runner detail, opened through `?runner=`. */
export function RunnerSheet({
  runner,
  pool,
  onOpenChange,
  onOpenPool,
  onRemove,
}: {
  runner: Runner | null
  pool?: RunnerPool
  onOpenChange: (open: boolean) => void
  onOpenPool: (id: string) => void
  onRemove: (id: string) => void
}) {
  return (
    <Sheet open={runner !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.detail, "flex flex-col gap-0 p-0")}
      >
        {runner && (
          <RunnerSheetBody
            runner={runner}
            pool={pool}
            onOpenPool={onOpenPool}
            onRemove={onRemove}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function RunnerSheetBody({
  runner,
  pool,
  onOpenPool,
  onRemove,
}: {
  runner: Runner
  pool?: RunnerPool
  onOpenPool: (id: string) => void
  onRemove: (id: string) => void
}) {
  const runs = runStore.use()
  const { paused } = fleetMetaStore.use()
  const status = displayStatus(runner, paused)
  const current = currentJobOf(runner, runs)
  const recent = recentJobsFor(runner.id, runs).filter(
    (j) =>
      !(current && j.run.id === current.run.id && j.job.id === current.job.id)
  )
  const actions = runnerActions(runner, status, onRemove)
  const primary = actions.filter((a) => !a.destructive)
  const first = primary[0]
  const remove = actions.find((a) => a.destructive)
  const reasons = primary.filter((a) => a.disabledReason)
  const progress = current
    ? Math.min(
        100,
        Math.round(
          (current.job.elapsedSec / Math.max(1, current.job.durationSec)) * 100
        )
      )
    : 0

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <StateBadge
            state={status}
            pulse={status === "Busy" || status === "Provisioning"}
          />
          <VersionTag version={runner.version} />
        </div>
        <SheetTitle className="font-mono text-lg leading-tight">
          {runner.name}
        </SheetTitle>
        <SheetDescription>
          {pool ? (
            <>
              <button
                type="button"
                onClick={() => onOpenPool(pool.id)}
                className="rounded-xs font-medium text-foreground underline decoration-muted-foreground/40 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {pool.name}
              </button>{" "}
              · {poolSpec(pool)}
            </>
          ) : (
            runner.poolId
          )}
        </SheetDescription>
      </SheetHeader>

      {/* Actions sit under the header, not in the footer: they keep the sheet
          open, and the toast that confirms them lands over the footer. */}
      {primary.length > 0 && (
        <div className="space-y-1.5 border-b bg-muted/30 px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {primary.map((a, i) => (
              <Button
                key={a.id}
                size="sm"
                variant={
                  i === 0 && !first?.disabledReason ? "default" : "outline"
                }
                disabled={Boolean(a.disabledReason)}
                onClick={a.run}
              >
                <a.icon /> {a.label}
              </Button>
            ))}
          </div>
          {reasons.length > 0 && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {reasons
                .map(
                  (a) =>
                    `${a.label.split(" ")[0]} is unavailable: ${a.disabledReason}`
                )
                .join(" ")}
            </p>
          )}
        </div>
      )}

      <SheetBody>
        <div className="flex flex-col gap-6">
          {runner.note && (
            <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm leading-relaxed">
              <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              {runner.note}
            </p>
          )}

          <section className="space-y-2">
            <Eyebrow as="h3">Current job</Eyebrow>
            {current ? (
              <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {current.job.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {current.pipelineName} #{current.run.number} ·{" "}
                      <span className="font-mono">{current.run.branch}</span>
                    </p>
                  </div>
                  <JobStatusBadge status={current.job.status} size="sm" />
                </div>
                <div>
                  <div
                    role="progressbar"
                    aria-label="Job progress"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-brand transition-[width] duration-700 motion-reduce:transition-none"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>
                      <DurationText seconds={current.job.elapsedSec} /> of ~
                      <DurationText seconds={current.job.durationSec} />
                    </span>
                    <Link
                      href={`/cicd/runs/${current.run.id}`}
                      className="inline-flex items-center gap-1 font-medium text-brand underline-offset-4 hover:underline"
                    >
                      Open run <ArrowRightIcon className="size-3" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                {status === "Idle"
                  ? "Idle. It takes the next job that targets "
                  : "No job. It is not in rotation for "}
                <span className="font-mono text-xs">
                  {pool?.labels[0] ?? runner.poolId}
                </span>
                .
              </p>
            )}
          </section>

          <section className="space-y-2">
            <Eyebrow as="h3">Machine</Eyebrow>
            <DetailList
              variant="rows"
              dense
              items={[
                {
                  label: "Runner id",
                  value: runner.id,
                  mono: true,
                  copyable: true,
                },
                {
                  label: "Address",
                  value: runner.ip,
                  mono: true,
                  copyable: true,
                },
                {
                  label: "Labels",
                  value: (
                    <span className="flex flex-wrap gap-1">
                      {(pool?.labels ?? []).map((l) => (
                        <MonoTag key={l} value={l} />
                      ))}
                    </span>
                  ),
                },
                {
                  label: "Uptime",
                  value:
                    status === "Offline" || status === "Provisioning" ? (
                      <span className="text-muted-foreground">Not running</span>
                    ) : (
                      <LiveDuration since={runner.startedAt} />
                    ),
                  hint: `Started ${formatDateTime(runner.startedAt)}`,
                },
                {
                  label: "Last heartbeat",
                  value:
                    status === "Provisioning" ? (
                      <span className="text-muted-foreground">
                        Waiting for the first one
                      </span>
                    ) : (
                      <TimeAgo iso={runner.lastSeen} />
                    ),
                },
                {
                  label: "Last 24 hours",
                  value: (
                    <span className="tabular-nums">
                      {runner.jobs24h} jobs · busy {runner.utilization24hPct}%
                      of the time
                    </span>
                  ),
                },
              ]}
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Eyebrow as="h3">Recent jobs</Eyebrow>
              <Link
                href={auditHref("cicd", runner.name)}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                <HistoryIcon className="size-3" /> Audit trail
              </Link>
            </div>
            {recent.length === 0 ? (
              <EmptyState
                size="sm"
                title="No jobs yet"
                description="Jobs appear here once the runner has picked one up."
              />
            ) : (
              <ul className="divide-y rounded-lg border">
                {recent.map(({ run, job, pipelineName }) => (
                  <li key={`${run.id}:${job.id}`}>
                    <Link
                      href={`/cicd/runs/${run.id}`}
                      className="flex items-center gap-3 px-3 py-2 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                    >
                      <JobStatusIcon status={job.status} className="shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {job.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {pipelineName} #{run.number}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                        <DurationText
                          seconds={job.elapsedSec || job.durationSec}
                          className="block text-foreground"
                        />
                        <TimeAgo iso={run.startedAt ?? run.queuedAt} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          remove && (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={remove.run}
            >
              <remove.icon /> Remove
            </Button>
          )
        }
      />
    </>
  )
}
