"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  ArrowUpRightIcon,
  LockIcon,
  RocketIcon,
  SnowflakeIcon,
  TerminalIcon,
} from "lucide-react"

import { RecordSection } from "@/components/record/record-section"
import { EmptyState } from "@/components/shared/empty-state"
import { RecordLink } from "@/components/shared/record-link"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  activeFreezeFor,
  hasFreezeException,
  getRunJob,
  runJobs,
  type CicdDeployment,
  type CicdEnvironment,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"

import { jobBlockedReason, useEngineNow } from "../../engine"
import {
  DeploymentStatusBadge,
  DurationText,
  EnvChip,
  JobStatusBadge,
  JobStatusIcon,
  MonoTag,
  StatusIcon,
  TimeAgo,
} from "../../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
} from "../../store"
import { GateActions } from "../gate-actions"
import type { RunNav } from "../use-run-nav"

interface Target {
  job: RunJob
  env?: CicdEnvironment
  deployment?: CicdDeployment
  gate?: RunJob
  smoke?: RunJob
}

function TargetRow({
  run,
  target,
  last,
  nav,
}: {
  run: PipelineRun
  target: Target
  last: boolean
  nav: RunNav
}) {
  const { job, env, deployment, gate, smoke } = target
  const now = useEngineNow()
  const freezes = freezeWindowStore.use()
  const frozen = env ? activeFreezeFor(env.id, freezes, now) : undefined
  const blocked = jobBlockedReason(run, job)
  const changeNumber = deployment?.changeNumber ?? run.links.changeNumber
  const excepted = frozen
    ? hasFreezeException(frozen, { changeNumber, pipelineId: run.pipelineId })
    : false
  const approvals = deployment?.approvals ?? []
  const approved = approvals.filter((a) => a.status === "Approved").length
  const required = deployment?.requiredApprovals ?? gate?.requiredApprovals ?? 0
  const status = deployment?.status

  return (
    <li className="relative flex gap-3 pb-6 last:pb-0">
      {!last && (
        <span
          aria-hidden
          className="absolute top-6 bottom-0 left-[9px] w-px bg-border"
        />
      )}
      <span className="relative z-10 mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-card">
        {status ? (
          <StatusIcon status={status} className="size-4" />
        ) : (
          <JobStatusIcon status={job.status} className="size-4" />
        )}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {env ? (
            <Link
              href={`/cicd/environments?env=${env.id}`}
              className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <EnvChip
                name={env.name}
                tier={env.tier}
                locked={Boolean(env.lock)}
                frozen={Boolean(frozen)}
              />
            </Link>
          ) : (
            <span className="text-sm font-medium">{job.name}</span>
          )}
          {status ? (
            <DeploymentStatusBadge
              status={status}
              size="sm"
              label={
                status === "Waiting approval"
                  ? `Waiting · ${approved} of ${required}`
                  : undefined
              }
            />
          ) : (
            <JobStatusBadge status={job.status} size="sm" />
          )}
          {deployment && (
            <RecordLink number={deployment.id} auto muted className="ml-auto" />
          )}
        </div>

        {deployment ? (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-muted-foreground">Version</dt>
              <dd className="mt-0.5">
                <MonoTag value={deployment.version} />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground">Strategy</dt>
              <dd className="mt-0.5 font-medium">{deployment.strategy}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground">Commits shipped</dt>
              <dd className="mt-0.5 font-medium tabular-nums">
                {deployment.commitsIncluded}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted-foreground">
                {deployment.finishedAt ? "Finished" : "Requested"}
              </dt>
              <dd className="mt-0.5 font-medium">
                <TimeAgo iso={deployment.finishedAt ?? deployment.startedAt} />
                {deployment.finishedAt && deployment.durationSec > 0 && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · took <DurationText seconds={deployment.durationSec} />
                  </span>
                )}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs text-muted-foreground">
            {job.status === "Skipped"
              ? "Not deployed: the job was skipped."
              : job.status === "Canceled"
                ? "Not deployed: the run was canceled first."
                : job.status === "Failed"
                  ? "The deploy job failed before a deployment was recorded."
                  : "The run has not reached this environment yet."}
          </p>
        )}

        {status === "In progress" && deployment && (
          <div className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={`Rollout to ${env?.name ?? "the environment"}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(deployment.progressPct)}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                style={{ width: `${deployment.progressPct}%` }}
              />
            </div>
            <span className="w-10 text-right font-mono text-2xs text-brand tabular-nums">
              {Math.round(deployment.progressPct)}%
            </span>
          </div>
        )}

        {(blocked || frozen || env?.lock) &&
          status !== "Succeeded" &&
          status !== "Rolled back" && (
            <p
              className={cn(
                "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
                blocked
                  ? "border-warning/40 bg-warning/10 text-warning-text"
                  : "bg-muted/30 text-muted-foreground"
              )}
            >
              {env?.lock ? (
                <LockIcon className="mt-0.5 size-3.5 shrink-0" />
              ) : (
                <SnowflakeIcon className="mt-0.5 size-3.5 shrink-0" />
              )}
              <span>
                {blocked ??
                  (env?.lock
                    ? `${env.name} is locked: ${env.lock.reason}`
                    : `${env?.name} is inside the freeze window "${frozen?.name}"${
                        excepted
                          ? `, and ${changeNumber ?? "this pipeline"} holds an exception, so this deployment may proceed once approved.`
                          : "."
                      }`)}{" "}
                <Link
                  href={
                    env?.lock || !frozen
                      ? `/cicd/environments?env=${env?.id}`
                      : `/cicd/controls?tab=freezes&freeze=${frozen.id}`
                  }
                  className="font-medium underline underline-offset-4"
                >
                  {env?.lock || !frozen ? "Open environment" : "Open window"}
                </Link>
              </span>
            </p>
          )}

        {required > 0 && (
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="text-xs font-medium">
                Approvals · {approved} of {required}
                {env?.protection.preventSelfApproval && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · no self-approval
                  </span>
                )}
              </p>
              {gate?.status === "Waiting approval" && (
                <GateActions run={run} job={gate} size="sm" />
              )}
            </div>
            {approvals.filter((a) => a.status !== "Pending").length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {approvals
                  .filter((a) => a.status !== "Pending")
                  .map((a) => (
                    <li
                      key={a.userId}
                      className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
                    >
                      <UserChip userId={a.userId} size="xs" />
                      <span
                        className={cn(
                          "font-medium",
                          a.status === "Approved"
                            ? "text-success-text"
                            : "text-danger-text"
                        )}
                      >
                        {a.status}
                      </span>
                      {a.at && (
                        <TimeAgo iso={a.at} className="text-muted-foreground" />
                      )}
                      {a.comment && (
                        <span className="basis-full pl-6.5 text-muted-foreground">
                          “{a.comment}”
                        </span>
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          {deployment?.changeNumber && (
            <span className="inline-flex items-center gap-1.5">
              Change <RecordLink number={deployment.changeNumber} auto />
            </span>
          )}
          {deployment?.releaseId && (
            <span className="inline-flex items-center gap-1.5">
              Release <RecordLink number={deployment.releaseId} auto />
            </span>
          )}
          {smoke && (
            <span className="inline-flex items-center gap-1.5">
              <JobStatusIcon status={smoke.status} className="size-3.5" />
              {smoke.name}: {smoke.status.toLowerCase()}
            </span>
          )}
          <Button
            variant="ghost"
            size="xs"
            className="-ml-1.5 text-muted-foreground"
            onClick={() => nav.openJob(job.id)}
          >
            <TerminalIcon /> Deploy log
          </Button>
          {deployment && (
            <Button
              variant="ghost"
              size="xs"
              className="-ml-1.5 text-muted-foreground"
              render={
                <Link href={`/cicd/environments?deployment=${deployment.id}`} />
              }
            >
              Deployment record <ArrowUpRightIcon />
            </Button>
          )}
        </div>
      </div>
    </li>
  )
}

/** Where a run deploys: one step per target environment, in pipeline order. */
export function DeploymentTab({ run, nav }: { run: PipelineRun; nav: RunNav }) {
  const deployments = deploymentStore.use()
  const environments = environmentStore.use()
  const artifacts = artifactStore.use()
  const jobs = runJobs(run)
  const own = deployments.filter(
    (d) => d.runId === run.id || run.deploymentIds.includes(d.id)
  )

  const targets: Target[] = jobs
    .filter((j) => j.kind === "deploy")
    .map((job) => {
      const deployment =
        own.find((d) => d.jobId === job.id) ??
        own.find((d) => d.envId === job.environmentId)
      const gate = deployment?.gateJobId
        ? getRunJob(run, deployment.gateJobId)
        : job.needs
            .map((id) => getRunJob(run, id))
            .find((j) => j?.manual && j.environmentId === job.environmentId)
      return {
        job,
        env: environments.find((e) => e.id === job.environmentId),
        deployment,
        gate,
        smoke: jobs.find(
          (j) => j.kind === "smoke" && j.environmentId === job.environmentId
        ),
      }
    })

  if (!targets.length)
    return (
      <EmptyState
        icon={<RocketIcon />}
        title="This run does not deploy"
        description="The pipeline has no deploy job. Deployments are made by the CD pipeline of the repository, or by promoting a version on Environments."
        action={
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/cicd/environments" />}
          >
            Open Environments
          </Button>
        }
      />
    )

  const artifactId =
    run.sourceArtifactId ?? own[0]?.artifactId ?? run.artifactIds[0]
  const artifact = artifacts.find((a) => a.id === artifactId)
  const reached = targets.filter(
    (t) => t.deployment?.status === "Succeeded"
  ).length

  return (
    <RecordSection
      title="Deployment"
      description={
        <>
          {reached} of {targets.length}{" "}
          {targets.length === 1 ? "environment" : "environments"} reached
          {artifact && (
            <>
              {" "}
              · ships{" "}
              <Link
                href={`/cicd/artifacts?artifact=${artifact.id}`}
                className="font-mono text-foreground underline-offset-4 hover:underline"
              >
                {artifact.name.split("/").pop()}:{artifact.version}
              </Link>
            </>
          )}
        </>
      }
      action={
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/cicd/environments" />}
        >
          Environments
        </Button>
      }
    >
      <ol className="flex flex-col">
        {targets.map((t, i) => (
          <TargetRow
            key={t.job.id}
            run={run}
            target={t}
            last={i === targets.length - 1}
            nav={nav}
          />
        ))}
      </ol>
    </RecordSection>
  )
}
