"use client"

import Link from "next/link"
import { cn } from "cn"
import { PlayCircleIcon, Undo2Icon } from "lucide-react"

import { DetailList, type DetailItem } from "@/components/shared/detail-list"
import { Eyebrow } from "@/components/shared/eyebrow"
import { RecordLink } from "@/components/shared/record-link"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { getPipeline, type CicdDeployment } from "@/lib/data/cicd"
import { formatDateTime } from "@/lib/format"

import {
  CommitRef,
  DeploymentStatusBadge,
  DurationText,
  MonoTag,
  TimeAgo,
  shortDigest,
} from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  runStore,
  secretStore,
} from "../store"
import { useEnvironmentActions, useLatched } from "./actions"
import { ApprovalActions } from "./approvals-tab"
import {
  ApprovalProgress,
  LiveEnvChip,
  ServiceName,
  StrategySteps,
} from "./parts"
import { rollbackTargets, strategyOptions } from "./selectors"

/** One deployment: what shipped where, how it went and who signed it off. */
export function DeploymentSheet({
  deploymentId,
  onClose,
}: {
  deploymentId: string | null
  onClose: () => void
}) {
  const deployments = deploymentStore.use()
  const shownId = useLatched(deploymentId)
  const deployment = deployments.find((d) => d.id === shownId)
  return (
    <Sheet open={Boolean(deploymentId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className={cn(sheetWidths.detail, "flex flex-col gap-0 p-0")}
      >
        {deployment ? (
          <DeploymentDetail deployment={deployment} />
        ) : (
          deploymentId && (
            <>
              <SheetHeader className="border-b px-6 py-5">
                <SheetTitle>Deployment not found</SheetTitle>
                <SheetDescription>
                  <span className="font-mono">{deploymentId}</span> is not in
                  this session. Deployments started in the browser are gone
                  after a reload.
                </SheetDescription>
              </SheetHeader>
              <SheetBody />
              <SheetFooterActions />
            </>
          )
        )}
      </SheetContent>
    </Sheet>
  )
}

function DeploymentDetail({ deployment: d }: { deployment: CicdDeployment }) {
  const actions = useEnvironmentActions()
  const deployments = deploymentStore.use()
  const env = environmentStore.use().find((e) => e.id === d.envId)
  const artifact = artifactStore.use().find((a) => a.id === d.artifactId)
  const runs = runStore.use()
  const run = runs.find((r) => r.id === d.runId)
  const build = runs.find((r) => r.id === artifact?.runId)
  const secrets = secretStore.use()
  const pipeline = getPipeline(d.pipelineId ?? run?.pipelineId)
  const commit = run?.commit ?? build?.commit
  const undone = deployments.find((x) => x.id === d.rollbackOf)
  const undoneBy = deployments.find((x) => x.rollbackOf === d.id)
  const { current, targets } = rollbackTargets(d.envId, d.repoId, deployments)
  const canReturn = targets.some((t) => t.id === d.id)
  const option = strategyOptions(
    secrets.find(
      (s) => s.name === "CANARY_STEPS" && s.scopeTargetId === d.envId
    )?.value
  ).find((o) => o.value === d.strategy)
  const stepIndex = option
    ? Math.min(
        option.steps.length - 1,
        Math.floor((d.progressPct / 100) * option.steps.length)
      )
    : 0

  const items: DetailItem[] = [
    {
      label: "Environment",
      value: env ? (
        <button
          type="button"
          onClick={() => actions.openEnvironment(env.id)}
          className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label={`Open ${env.name}`}
        >
          <LiveEnvChip env={env} className="cursor-pointer" />
        </button>
      ) : (
        d.envId
      ),
    },
    {
      label: "Artifact",
      value: (
        <span className="flex flex-wrap items-center gap-1.5">
          <RecordLink number={d.artifactId} auto />
          {artifact && (
            <MonoTag
              value={shortDigest(artifact.digest)}
              copyValue={artifact.digest}
              copyable
            />
          )}
        </span>
      ),
    },
    {
      label: "Commit",
      value: (
        <CommitRef
          sha={d.sha}
          message={commit?.message}
          authorId={commit?.authorId}
          className="text-xs"
        />
      ),
    },
    {
      label: "Ships",
      value: `${d.commitsIncluded} commit${d.commitsIncluded === 1 ? "" : "s"} since the previous deployment`,
    },
    {
      label: d.requiredApprovals > 0 ? "Requested by" : "Deployed by",
      value: <UserChip userId={d.deployedById} size="xs" />,
    },
    {
      label: d.requiredApprovals > 0 ? "Requested" : "Started",
      value: (
        <span>
          <TimeAgo iso={d.startedAt} />{" "}
          <span className="text-muted-foreground">
            · {formatDateTime(d.startedAt)}
          </span>
        </span>
      ),
    },
    {
      label: "Rollout time",
      value:
        d.status === "Waiting approval" || d.status === "Canceled" ? (
          <span className="text-muted-foreground">Not started</span>
        ) : (
          <DurationText seconds={d.durationSec} />
        ),
    },
  ]
  if (d.runId)
    items.push({
      label: "Pipeline run",
      value: (
        <span className="flex flex-wrap items-center gap-1.5">
          <RecordLink number={d.runId} auto />
          {pipeline && (
            <Link
              href={`/cicd/pipelines/${pipeline.id}`}
              className="truncate text-xs text-muted-foreground"
            >
              {pipeline.name}
              {run ? ` #${run.number}` : ""}
            </Link>
          )}
        </span>
      ),
    })
  else
    items.push({
      label: "Source",
      value: d.rollbackOf
        ? "Rollback from the Environments page"
        : "Manual promotion from the Environments page",
    })
  if (d.changeNumber)
    items.push({
      label: "Change",
      value: <RecordLink number={d.changeNumber} auto />,
    })
  const releaseId = d.releaseId ?? run?.links.releaseId
  if (releaseId)
    items.push({
      label: "Release",
      value: <RecordLink number={releaseId} auto />,
    })
  if (undone)
    items.push({
      label: "Rolls back",
      value: (
        <button
          type="button"
          className="font-mono text-xs underline-offset-4 hover:underline"
          onClick={() => actions.openDeployment(undone.id)}
        >
          {undone.id} · {undone.version}
        </button>
      ),
    })
  if (undoneBy)
    items.push({
      label: "Rolled back by",
      value: (
        <button
          type="button"
          className="font-mono text-xs underline-offset-4 hover:underline"
          onClick={() => actions.openDeployment(undoneBy.id)}
        >
          {undoneBy.id} · {undoneBy.version}
        </button>
      ),
    })

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5 pr-12">
        <div className="flex flex-col gap-1">
          <Eyebrow as="span" className="font-mono normal-case">
            {d.id}
          </Eyebrow>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <ServiceName repoId={d.repoId} className="text-base" />
            <MonoTag value={d.version} />
          </SheetTitle>
          <SheetDescription className="sr-only">
            Deployment of {d.version} to {env?.name ?? d.envId}
          </SheetDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DeploymentStatusBadge
            status={d.status}
            label={
              d.status === "In progress"
                ? `In progress · ${d.progressPct}%`
                : undefined
            }
          />
          {d.status === "Succeeded" && current?.id === d.id && (
            <span className="text-xs text-muted-foreground">
              Running in {env?.name}
            </span>
          )}
        </div>
      </SheetHeader>

      <SheetBody className="flex flex-col gap-6">
        {d.note && (
          <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {d.note}
          </p>
        )}

        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow as="h3">{d.strategy} rollout</Eyebrow>
            {d.status === "In progress" && (
              <span className="text-xs text-muted-foreground tabular-nums">
                <DurationText seconds={d.durationSec} /> elapsed
              </span>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="Rollout progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={d.status === "Succeeded" ? 100 : d.progressPct}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-700 ease-linear motion-reduce:transition-none",
                d.status === "Succeeded"
                  ? "bg-success"
                  : d.status === "Failed" || d.status === "Rolled back"
                    ? "bg-destructive"
                    : d.status === "In progress"
                      ? "bg-brand"
                      : "bg-muted-foreground/30"
              )}
              style={{
                width: `${d.status === "Succeeded" || d.status === "Rolled back" ? 100 : d.progressPct}%`,
              }}
            />
          </div>
          {option && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StrategySteps option={option} />
              {d.status === "In progress" && (
                <span className="text-xs text-brand">
                  at {option.steps[stepIndex]}
                </span>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-1">
          <Eyebrow as="h3">Details</Eyebrow>
          <DetailList variant="rows" dense items={items} />
        </section>

        {(d.requiredApprovals > 0 || d.approvals.length > 0) && (
          <section className="flex flex-col gap-2.5">
            <Eyebrow as="h3">Sign-off</Eyebrow>
            <ApprovalProgress deployment={d} />
            {d.status === "Waiting approval" && (
              <ApprovalActions deployment={d} className="pt-1" />
            )}
          </section>
        )}
      </SheetBody>

      <SheetFooterActions
        cancelLabel="Close"
        tertiary={
          canReturn ? (
            <Button
              variant="ghost"
              className="text-danger-text"
              onClick={() =>
                actions.rollback({
                  envId: d.envId,
                  repoId: d.repoId,
                  deploymentId: d.id,
                })
              }
            >
              <Undo2Icon /> Roll back to this
            </Button>
          ) : undefined
        }
        secondary={
          d.runId ? (
            <Button
              variant="outline"
              render={<Link href={`/cicd/runs/${d.runId}`} />}
            >
              <PlayCircleIcon /> Open run
            </Button>
          ) : undefined
        }
      />
    </>
  )
}
