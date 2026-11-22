"use client"

import Link from "next/link"
import { PencilIcon, XIcon } from "lucide-react"

import { DetailList, type DetailItem } from "@/components/shared/detail-list"
import { Eyebrow } from "@/components/shared/eyebrow"
import { Button } from "@/components/ui/button"
import {
  pipelineJobs,
  poolIdForLabel,
  type Pipeline,
  type PipelineJobDef,
} from "@/lib/data/cicd"
import {
  EnvChip,
  JobKindIcon,
  MonoTag,
  formatSeconds,
  jobKindLabel,
} from "../../kit"
import { environmentStore } from "../../store"
import type { JobInsight } from "../selectors"

/** Definition of one job: where it runs, what it waits for, what it does. */
export function JobDetail({
  pipeline,
  job,
  insight,
  onClose,
  onEdit,
}: {
  pipeline: Pipeline
  job: PipelineJobDef
  insight?: JobInsight
  onClose: () => void
  onEdit: () => void
}) {
  const envs = environmentStore.use()
  const env = envs.find((e) => e.id === job.environmentId)
  const all = pipelineJobs(pipeline)
  const stage = pipeline.stages.find((s) => s.jobs.includes(job))
  const dependents = all.filter((j) => j.needs.includes(job.id))

  const items: DetailItem[] = [
    {
      label: "Runs on",
      value: (
        <Link href={`/cicd/runners?pool=${poolIdForLabel(job.runsOn)}`}>
          <MonoTag value={job.runsOn} />
        </Link>
      ),
    },
    {
      label: "Timeout",
      value: (
        <span className="tabular-nums">
          {job.timeoutMin >= 120
            ? `${Math.round(job.timeoutMin / 60)} h`
            : `${job.timeoutMin} min`}
          {job.typicalSec > 0 && (
            <span className="text-muted-foreground">
              {" "}
              · typically {formatSeconds(job.typicalSec)}
            </span>
          )}
        </span>
      ),
    },
    {
      label: "Needs",
      value: job.needs.length ? (
        <span className="flex flex-wrap gap-1">
          {job.needs.map((id) => (
            <MonoTag key={id} value={id} />
          ))}
        </span>
      ) : (
        <span className="text-muted-foreground">
          Nothing: starts with the run
        </span>
      ),
    },
    {
      label: "Unblocks",
      value: dependents.length ? (
        <span className="flex flex-wrap gap-1">
          {dependents.map((j) => (
            <MonoTag key={j.id} value={j.id} />
          ))}
        </span>
      ) : (
        <span className="text-muted-foreground">Nothing: end of a path</span>
      ),
    },
  ]
  if (job.manual)
    items.push({
      label: "Gate",
      value: env
        ? `Manual approval: ${env.protection.requiredApprovals || 1} of the environment's approvers${env.protection.preventSelfApproval ? ", not the author" : ""}`
        : "Manual approval: 1 approver",
    })
  if (env)
    items.push({
      label: "Environment",
      value: (
        <Link href={`/cicd/environments?env=${env.id}`}>
          <EnvChip
            name={env.name}
            tier={env.tier}
            locked={Boolean(env.lock)}
            size="sm"
          />
        </Link>
      ),
    })
  if (job.matrix)
    items.push({
      label: "Matrix",
      value: (
        <span className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-xs text-muted-foreground">
            {job.matrix.key}
          </span>
          {job.matrix.values.map((v) => (
            <MonoTag key={v} value={v} />
          ))}
        </span>
      ),
    })
  const conditions = [
    job.defaultBranchOnly && "Default branch and tags only",
    job.allowFailure && "May fail without failing the run",
  ].filter(Boolean)
  if (conditions.length)
    items.push({ label: "Conditions", value: conditions.join(". ") })
  if (insight && insight.executions > 0)
    items.push({
      label: "Recent",
      value: (
        <span className="tabular-nums">
          avg {formatSeconds(insight.avgSec)} · peak{" "}
          {formatSeconds(insight.maxSec)} ·{" "}
          <span className={insight.failures ? "text-danger-text" : undefined}>
            {insight.failures} of {insight.executions} failed
          </span>
        </span>
      ),
    })

  return (
    <div className="rounded-lg border bg-muted/20">
      <div className="flex items-center gap-2.5 border-b px-3 py-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground">
          <JobKindIcon kind={job.kind} className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{job.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="font-mono">{job.id}</span> ·{" "}
            {jobKindLabel(job.kind)} · {stage?.name} stage
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <PencilIcon /> Edit
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close job details"
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
      <div className="grid gap-x-8 gap-y-4 p-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <DetailList items={items} variant="rows" dense />
        <div className="min-w-0">
          <Eyebrow as="h4" className="mb-2">
            Steps
          </Eyebrow>
          {job.steps.length ? (
            <ol className="flex flex-col gap-1.5">
              {job.steps.map((step, i) => (
                <li key={step.id} className="flex min-w-0 gap-2 text-xs">
                  <span className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p>{step.name}</p>
                    {(step.run ?? step.uses) && (
                      <p
                        className="truncate font-mono text-2xs text-muted-foreground"
                        title={step.run ?? step.uses}
                      >
                        {step.run ? `$ ${step.run}` : `uses ${step.uses}`}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-muted-foreground">
              No steps: the run waits here for a decision.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
