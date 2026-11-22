"use client"

import Link from "next/link"
import { cn } from "cn"
import { CirclePauseIcon } from "lucide-react"

import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Card } from "@/components/ui/card"
import { describeTrigger } from "@/lib/data/cicd"
import {
  BranchChip,
  DurationText,
  FailureBadge,
  KindBadge,
  ProviderIcon,
  RunHistoryStrip,
  RunStatusIcon,
  StageDots,
  TimeAgo,
  TriggerChip,
} from "../kit"
import { successTone } from "./pipeline-table"
import { PipelineRowActions, type PipelineRow } from "./row"

/** Grid view: one health card per pipeline. */
export function PipelineCards({ rows }: { rows: PipelineRow[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
      {rows.map((row) => (
        <li key={row.pipeline.id} className="min-w-0">
          <PipelineCard row={row} />
        </li>
      ))}
    </ul>
  )
}

function PipelineCard({ row }: { row: PipelineRow }) {
  const { pipeline, repo, stats, runs } = row
  const run = stats.lastRun
  return (
    <Card className="h-full gap-0 py-0">
      <div className="flex items-start gap-2.5 px-4 pt-4">
        <span className="mt-0.5 shrink-0">
          {!pipeline.enabled ? (
            <CirclePauseIcon
              className="size-4 text-muted-foreground"
              role="img"
              aria-label="Paused"
            />
          ) : run ? (
            <RunStatusIcon status={run.status} />
          ) : (
            <RunStatusIcon status="Skipped" decorative />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`/cicd/pipelines/${pipeline.id}`}
            className="block truncate text-sm font-medium underline-offset-4 hover:underline"
          >
            {pipeline.name}
          </Link>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {repo && <ProviderIcon provider={repo.provider} decorative />}
            <span className="truncate font-mono">
              {repo?.fullName ?? pipeline.repoId}
            </span>
          </p>
        </div>
        <StateBadge state={stats.health} size="sm" className="shrink-0" />
      </div>

      <div className="mt-4 px-4">
        <RunHistoryStrip
          runs={runs}
          count={24}
          fluid
          scaleSec={stats.p95DurationSec || undefined}
          className="h-9"
        />
      </div>

      <dl className="mt-3 grid grid-cols-3 divide-x border-y text-center">
        <Figure label="Success 7d">
          <span className={successTone(stats.successRate7d)}>
            {stats.successRate7d === null
              ? "–"
              : `${Math.round(stats.successRate7d)}%`}
          </span>
        </Figure>
        <Figure label="p50">
          <DurationText seconds={stats.p50DurationSec || undefined} />
        </Figure>
        <Figure label="Runs 7d">{stats.runs7d}</Figure>
      </dl>

      <div className="flex min-h-14 flex-col justify-center gap-1.5 px-4 py-3">
        {!pipeline.enabled ? (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {pipeline.pausedReason ?? "Paused"}
          </p>
        ) : run ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <StageDots stages={run.stages} size="sm" />
              <Link
                href={`/cicd/runs/${run.id}`}
                className="font-mono text-xs underline-offset-4 hover:underline"
              >
                #{run.number}
              </Link>
              <TimeAgo
                iso={run.queuedAt}
                className="text-xs whitespace-nowrap text-muted-foreground"
              />
              {run.failure && (
                <FailureBadge
                  category={run.failure.category}
                  size="sm"
                  className="ml-auto shrink-0"
                />
              )}
            </div>
            <BranchChip
              branch={run.branch}
              pullRequest={run.pullRequest?.number}
              className="w-fit"
            />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            No run yet. Start one by hand or wait for a trigger.
          </p>
        )}
      </div>

      <div className="mt-auto flex items-center gap-2 border-t bg-muted/30 px-4 py-2">
        <KindBadge kind={pipeline.kind} size="sm" />
        <div className="flex items-center gap-1.5">
          {pipeline.triggers.map((t) => (
            <TriggerChip
              key={t.kind}
              kind={t.kind}
              variant="icon"
              label={describeTrigger(t)}
            />
          ))}
        </div>
        <UserChip userId={pipeline.ownerId} hideName className="ml-1" />
        <div className="ml-auto">
          <PipelineRowActions row={row} />
        </div>
      </div>
    </Card>
  )
}

function Figure({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5 px-2 py-2">
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-sm font-semibold tabular-nums")}>{children}</dd>
    </div>
  )
}
