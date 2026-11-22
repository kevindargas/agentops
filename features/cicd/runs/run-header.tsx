"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  BanIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  FileClockIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GitPullRequestIcon,
  LinkIcon,
  ListIcon,
  RotateCcwIcon,
  RotateCwIcon,
  TagIcon,
  TimerIcon,
  WorkflowIcon,
} from "lucide-react"
import { toast } from "sonner"

import { MetaItem, RecordHeader } from "@/components/record/record-header"
import type { RecordOverflowItem } from "@/components/record/record-overflow-menu"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { auditHref } from "@/features/agentops/audit/audit-store"
import {
  isRunActive,
  runActiveSec,
  type Pipeline,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"

import {
  DurationText,
  FailureBadge,
  KindBadge,
  LiveDuration,
  RunStatusBadge,
  RunStatusIcon,
  TimeAgo,
  shortSha,
  triggerIcon,
  triggerLabel,
} from "../kit"
import { GateActions } from "./gate-actions"

/** Attempt 1 | 2 | 3 links, shown when a run number was retried. */
function AttemptSwitcher({
  run,
  attempts,
}: {
  run: PipelineRun
  attempts: PipelineRun[]
}) {
  if (attempts.length < 2) return null
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground">Attempt</span>
      <span
        role="group"
        aria-label="Attempts of this run"
        className="inline-flex items-center rounded-md border bg-card p-0.5"
      >
        {attempts.map((a) => {
          const current = a.id === run.id
          return (
            <Tooltip key={a.id}>
              <TooltipTrigger
                render={
                  <Link
                    href={`/cicd/runs/${a.id}`}
                    aria-current={current ? "page" : undefined}
                    aria-label={`Attempt ${a.attempt}, ${a.status}`}
                    className={cn(
                      "inline-flex h-5 min-w-6 items-center justify-center gap-1 rounded-sm px-1.5 font-mono text-2xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      current
                        ? "bg-muted font-semibold text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  />
                }
              >
                <RunStatusIcon
                  status={a.status}
                  decorative
                  className="size-3"
                />
                {a.attempt}
              </TooltipTrigger>
              <TooltipContent>
                Attempt {a.attempt} · {a.status} · {a.id}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </span>
    </span>
  )
}

function StepLink({
  run,
  direction,
}: {
  run: PipelineRun | undefined
  direction: "newer" | "older"
}) {
  const Icon = direction === "newer" ? ChevronUpIcon : ChevronDownIcon
  const label = run
    ? `${direction === "newer" ? "Newer" : "Older"} run #${run.number}${run.attempt > 1 ? `, attempt ${run.attempt}` : ""} (${run.status})`
    : `No ${direction} run of this pipeline`
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        {run ? (
          <Button
            variant="outline"
            size="icon"
            aria-label={label}
            render={<Link href={`/cicd/runs/${run.id}`} />}
          >
            <Icon />
          </Button>
        ) : (
          <Button variant="outline" size="icon" aria-label={label} disabled>
            <Icon />
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function RunHeader({
  run,
  pipeline,
  attempts,
  newer,
  older,
  gate,
  onCancel,
  onRerun,
}: {
  run: PipelineRun
  pipeline: Pipeline | undefined
  attempts: PipelineRun[]
  newer?: PipelineRun
  older?: PipelineRun
  /** The gate the run is parked at, when it is waiting. */
  gate?: RunJob
  onCancel: () => void
  onRerun: (failedOnly: boolean) => void
}) {
  const active = isRunActive(run)
  const name = pipeline?.name ?? run.pipelineId
  const actor = getUser(run.trigger.actorId)
  const approved =
    gate?.approvals.filter((a) => a.status === "Approved").length ?? 0
  const subject = run.pullRequest?.title ?? run.commit.message.split("\n")[0]

  const overflow: RecordOverflowItem[] = [
    {
      label: "Copy link to this run",
      icon: <LinkIcon />,
      onSelect: () => {
        const url = window.location.href
        void navigator.clipboard
          ?.writeText(url)
          .then(() => toast.success("Link copied", { description: url }))
          .catch(() =>
            toast.error("Clipboard is not available in this browser")
          )
        return false
      },
    },
    {
      label: "Open pipeline",
      icon: <WorkflowIcon />,
      href: `/cicd/pipelines/${run.pipelineId}`,
    },
    {
      label: "All runs of this pipeline",
      icon: <ListIcon />,
      href: `/cicd/runs?pipeline=${run.pipelineId}`,
    },
    {
      label: "Audit history",
      icon: <FileClockIcon />,
      href: auditHref("cicd", run.id),
    },
    ...(run.status === "Failed"
      ? [
          {
            label: "Re-run all jobs",
            icon: <RotateCwIcon />,
            separatorBefore: true,
            onSelect: () => {
              onRerun(false)
              return false
            },
          },
        ]
      : gate
        ? [
            {
              label: "Cancel run",
              icon: <BanIcon />,
              separatorBefore: true,
              onSelect: () => {
                onCancel()
                return false
              },
            },
          ]
        : []),
  ]

  return (
    <RecordHeader
      number={run.id}
      title={`${name} #${run.number}`}
      description={subject}
      backHref="/cicd/runs"
      backLabel="Runs"
      badges={
        <>
          <RunStatusBadge
            status={run.status}
            label={
              gate
                ? `Waiting · ${approved} of ${gate.requiredApprovals}`
                : undefined
            }
          />
          {run.failure && run.status === "Failed" && (
            <FailureBadge category={run.failure.category} />
          )}
          {pipeline && <KindBadge kind={pipeline.kind} />}
          <AttemptSwitcher run={run} attempts={attempts} />
        </>
      }
      meta={
        <>
          <MetaItem
            label="Pipeline"
            icon={<WorkflowIcon />}
            href={`/cicd/pipelines/${run.pipelineId}`}
          >
            {name}
          </MetaItem>
          <MetaItem
            label={run.trigger.tag ? "Tag" : "Branch"}
            icon={run.trigger.tag ? <TagIcon /> : <GitBranchIcon />}
            href={`/cicd/runs?branch=${encodeURIComponent(run.branch)}`}
            className="max-w-64"
          >
            <span className="font-mono">{run.trigger.tag ?? run.branch}</span>
          </MetaItem>
          {run.pullRequest && (
            <MetaItem label="PR" icon={<GitPullRequestIcon />}>
              <span className="font-mono">#{run.pullRequest.number}</span>
            </MetaItem>
          )}
          <MetaItem label="Commit" icon={<GitCommitHorizontalIcon />}>
            <span className="font-mono">{shortSha(run.commit.sha)}</span>
          </MetaItem>
          {run.version && !run.trigger.tag && (
            <MetaItem label="Version" icon={<TagIcon />}>
              <span className="font-mono">{run.version}</span>
            </MetaItem>
          )}
          <MetaItem
            label={triggerLabel(run.trigger.kind)}
            icon={React.createElement(triggerIcon(run.trigger.kind))}
          >
            {actor ? `by ${actor.name}` : "automatic"}
          </MetaItem>
          <MetaItem
            label={run.startedAt ? "Started" : "Queued"}
            icon={<ClockIcon />}
          >
            <TimeAgo iso={run.startedAt ?? run.queuedAt} />
          </MetaItem>
          {run.status === "Queued" ? (
            <MetaItem label="In queue" icon={<TimerIcon />} tone="muted">
              <LiveDuration since={run.queuedAt} />
            </MetaItem>
          ) : (
            run.startedAt && (
              <MetaItem
                label={run.status === "Running" ? "Elapsed" : "Duration"}
                icon={<TimerIcon />}
                tone={run.status === "Running" ? "progress" : "default"}
              >
                <DurationText seconds={runActiveSec(run)} />
              </MetaItem>
            )
          )}
        </>
      }
      actions={
        <>
          {gate && <GateActions run={run} job={gate} />}
          {active && !gate && (
            <Button variant="outline" onClick={onCancel}>
              <BanIcon /> Cancel run
            </Button>
          )}
          {!active &&
            (run.status === "Failed" ? (
              <Button onClick={() => onRerun(true)}>
                <RotateCcwIcon /> Re-run failed jobs
              </Button>
            ) : (
              <Button variant="outline" onClick={() => onRerun(false)}>
                <RotateCwIcon /> Re-run
              </Button>
            ))}
          <span
            role="group"
            aria-label="Runs of this pipeline"
            className="inline-flex items-center gap-1"
          >
            <StepLink run={newer} direction="newer" />
            <StepLink run={older} direction="older" />
          </span>
        </>
      }
      overflow={overflow}
    />
  )
}
