"use client"

import { DAY_MS } from "../../kit/format"
import * as React from "react"
import Link from "next/link"
import { ArrowRightIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"

import { RecordLayout } from "@/components/record/record-layout"
import { RecordSection } from "@/components/record/record-section"
import { Eyebrow } from "@/components/shared/eyebrow"
import { UserChip } from "@/components/shared/user-chip"
import { Switch } from "@/components/ui/switch"
import {
  describeTrigger,
  type Pipeline,
  type PipelineRun,
  type PipelineTrigger,
  type Repository,
} from "@/lib/data/cicd"
import { occurrences } from "@/lib/data/schedules"
import { clock } from "@/lib/data/seed"
import { formatDateTime, formatUntil } from "@/lib/format"
import {
  RunStatusIcon,
  SegmentBar,
  TimeAgo,
  triggerIcon,
  triggerLabel,
} from "../../kit"
import { pipelineStore } from "../../store"
import { updatePipeline } from "../actions"
import { patchPipelineExtras, usePipelineExtras } from "../extras-store"
import { lastRunForTrigger } from "../selectors"
import {
  TriggerFields,
  defaultTrigger,
  isValidCron,
  triggerCopy,
  triggerKinds,
  type TriggerKind,
} from "../trigger-fields"

/** What starts this pipeline: one card per trigger kind. */
export function TriggersTab({
  pipeline,
  repo,
  runs,
}: {
  pipeline: Pipeline
  repo: Repository | undefined
  runs: PipelineRun[]
}) {
  const pipelines = pipelineStore.use()
  const extras = usePipelineExtras(pipeline)

  const sortTriggers = (list: PipelineTrigger[]) =>
    [...list].sort(
      (a, b) => triggerKinds.indexOf(a.kind) - triggerKinds.indexOf(b.kind)
    )

  function toggle(kind: TriggerKind, on: boolean) {
    const current = pipeline.triggers.find((t) => t.kind === kind)
    if (on) {
      const restored =
        extras.pausedTriggers.find((t) => t.kind === kind) ??
        defaultTrigger(kind, pipeline, repo, pipelines)
      updatePipeline(
        pipeline,
        { triggers: sortTriggers([...pipeline.triggers, restored]) },
        {
          action: "trigger_enabled",
          summary: `Enabled the ${triggerLabel(kind)} trigger on ${pipeline.name}`,
          after: describeTrigger(restored, pipelines),
        }
      )
      patchPipelineExtras(pipeline, {
        pausedTriggers: extras.pausedTriggers.filter((t) => t.kind !== kind),
      })
      toast.success(`${triggerCopy[kind].title} trigger on`, {
        description: describeTrigger(restored, pipelines),
      })
      return
    }
    if (!current) return
    updatePipeline(
      pipeline,
      { triggers: pipeline.triggers.filter((t) => t.kind !== kind) },
      {
        action: "trigger_disabled",
        summary: `Disabled the ${triggerLabel(kind)} trigger on ${pipeline.name}`,
        before: describeTrigger(current, pipelines),
      }
    )
    patchPipelineExtras(pipeline, {
      pausedTriggers: [
        ...extras.pausedTriggers.filter((t) => t.kind !== kind),
        current,
      ],
    })
    toast(`${triggerCopy[kind].title} trigger off`, {
      description:
        "Its settings are kept and come back when you switch it on again.",
    })
  }

  function change(next: PipelineTrigger) {
    const prev = pipeline.triggers.find((t) => t.kind === next.kind)
    updatePipeline(
      pipeline,
      {
        triggers: pipeline.triggers.map((t) =>
          t.kind === next.kind ? next : t
        ),
      },
      {
        action: "trigger_updated",
        summary: `Changed the ${triggerLabel(next.kind)} trigger on ${pipeline.name}`,
        before: prev ? describeTrigger(prev, pipelines) : undefined,
        after: describeTrigger(next, pipelines),
      }
    )
    toast.success("Trigger updated", {
      description: describeTrigger(next, pipelines),
    })
  }

  // Runs per trigger kind over the last 30 days of history.
  const since = new Date(clock().getTime() - 30 * DAY_MS).toISOString()
  const recent = runs.filter((r) => r.queuedAt >= since)
  const byKind = triggerKinds
    .map((kind, i) => ({
      key: kind,
      label: triggerLabel(kind),
      value: recent.filter((r) => r.trigger.kind === kind).length,
      fill: `bg-chart-${i + 1}`,
    }))
    .filter((s) => s.value > 0)

  return (
    <RecordLayout
      aside={
        <>
          <RecordSection title="What started the runs" size="sm">
            {byKind.length ? (
              <SegmentBar
                segments={byKind}
                legend
                size="md"
                ariaLabel="Runs by trigger over the last 30 days"
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                No run in the last 30 days.
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground tabular-nums">
              {recent.length} runs in the last 30 days.
            </p>
          </RecordSection>
          <RecordSection title="How triggers combine" size="sm">
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-xs text-muted-foreground">
              <li>
                Any enabled trigger can start a run; one event starts one run.
              </li>
              <li>
                Jobs marked default branch only are skipped on pull requests and
                feature branches.
              </li>
              <li>
                Concurrency decides what happens when a trigger fires during a
                run. Change it under Settings.
              </li>
              <li>
                A paused pipeline ignores every trigger, including manual
                dispatch.
              </li>
            </ul>
          </RecordSection>
        </>
      }
    >
      {pipeline.triggers.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning-text" />
          <p>
            <span className="font-medium">
              Nothing can start this pipeline.
            </span>{" "}
            <span className="text-muted-foreground">
              Switch on at least one trigger. Manual dispatch is the least it
              needs to be run by hand.
            </span>
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <ul className="divide-y">
          {triggerKinds.map((kind) => {
            const trigger = pipeline.triggers.find((t) => t.kind === kind)
            const last = lastRunForTrigger(kind, pipeline.id, runs)
            return (
              <li key={kind} className="flex flex-col gap-3 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <span
                    className={
                      trigger
                        ? "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-foreground"
                        : "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground"
                    }
                  >
                    {React.createElement(triggerIcon(kind), {
                      className: "size-3.5",
                    })}
                  </span>
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`trigger-${kind}`}
                      className="text-sm font-medium"
                    >
                      {triggerCopy[kind].title}
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {trigger && kind !== "manual"
                        ? describeTrigger(trigger, pipelines)
                        : triggerCopy[kind].description}
                    </p>
                  </div>
                  <div className="hidden shrink-0 text-right text-xs sm:block">
                    <LastTriggered run={last} />
                  </div>
                  <Switch
                    id={`trigger-${kind}`}
                    className="mt-1"
                    checked={Boolean(trigger)}
                    onCheckedChange={(on) => toggle(kind, on)}
                  />
                </div>
                <div className="pl-10 text-xs sm:hidden">
                  <LastTriggered run={last} />
                </div>
                {trigger && kind !== "manual" && (
                  <div className="flex flex-col gap-3 pl-10">
                    <TriggerFields
                      trigger={trigger}
                      pipelines={pipelines}
                      selfId={pipeline.id}
                      idPrefix="trg"
                      onChange={change}
                    />
                    {trigger.kind === "pull_request" && (
                      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                        <InlineSwitch
                          id="trg-pr-drafts"
                          label="Skip draft pull requests"
                          checked={extras.pullRequest.skipDrafts}
                          onChange={(on) => {
                            patchPipelineExtras(pipeline, {
                              pullRequest: {
                                ...extras.pullRequest,
                                skipDrafts: on,
                              },
                            })
                            toast.success(
                              on
                                ? "Draft pull requests are skipped"
                                : "Draft pull requests start runs"
                            )
                          }}
                        />
                        <InlineSwitch
                          id="trg-pr-forks"
                          label="Forks need approval to run"
                          checked={extras.pullRequest.forksNeedApproval}
                          onChange={(on) => {
                            patchPipelineExtras(pipeline, {
                              pullRequest: {
                                ...extras.pullRequest,
                                forksNeedApproval: on,
                              },
                            })
                            toast.success(
                              on
                                ? "Runs from forks wait for a maintainer"
                                : "Runs from forks start without approval"
                            )
                          }}
                        />
                      </div>
                    )}
                    {trigger.kind === "schedule" &&
                      isValidCron(trigger.cron) && (
                        <NextRuns
                          cron={trigger.cron}
                          timezone={trigger.timezone}
                          paused={!pipeline.enabled}
                        />
                      )}
                    {trigger.kind === "upstream" && trigger.pipelineId && (
                      <Link
                        href={`/cicd/pipelines/${trigger.pipelineId}`}
                        className="inline-flex w-fit items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
                      >
                        Open upstream pipeline
                        <ArrowRightIcon className="size-3" />
                      </Link>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </RecordLayout>
  )
}

function LastTriggered({ run }: { run: PipelineRun | undefined }) {
  if (!run)
    return <span className="text-muted-foreground">Never triggered</span>
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
      <RunStatusIcon status={run.status} className="size-3.5" />
      <Link
        href={`/cicd/runs/${run.id}`}
        className="font-mono text-foreground underline-offset-4 hover:underline"
      >
        #{run.number}
      </Link>
      <TimeAgo iso={run.queuedAt} />
      {run.trigger.actorId && (
        <UserChip userId={run.trigger.actorId} hideName size="xs" />
      )}
    </span>
  )
}

function NextRuns({
  cron,
  timezone,
  paused,
}: {
  cron: string
  timezone: string
  paused: boolean
}) {
  const now = clock()
  const next = occurrences(
    cron,
    now,
    new Date(now.getTime() + 90 * DAY_MS),
    timezone,
    5
  )
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2.5">
      <Eyebrow as="h4">Next 5 runs</Eyebrow>
      {paused && (
        <p className="mt-1 text-xs text-warning-text">
          The pipeline is paused, so these are skipped until it is resumed.
        </p>
      )}
      <ol className="mt-2 grid gap-x-6 gap-y-1 text-xs tabular-nums sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-3">
        {next.map((iso, i) => (
          <li
            key={iso}
            className={
              paused
                ? "flex justify-between gap-3 text-muted-foreground line-through"
                : "flex justify-between gap-3"
            }
          >
            <span>
              <span className="mr-2 text-muted-foreground">{i + 1}</span>
              {formatDateTime(iso)}
            </span>
            <span className="text-muted-foreground">
              {formatUntil(iso, now)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function InlineSwitch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
