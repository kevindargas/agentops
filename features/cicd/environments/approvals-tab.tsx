"use client"

import * as React from "react"
import { cn } from "cn"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClockIcon,
  ShieldCheckIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { RecordLink } from "@/components/shared/record-link"
import { UserChip } from "@/components/shared/user-chip"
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
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { approverGroupNames, type CicdDeployment } from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"

import {
  approveDeployment,
  describeBlocked,
  engineNow,
  rejectDeployment,
} from "../engine"
import {
  CommitRef,
  DeploymentStatusBadge,
  LiveDuration,
  MonoTag,
  TimeAgo,
} from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  gateStore,
  runStore,
} from "../store"
import { useEnvironmentActions } from "./actions"
import {
  ApprovalProgress,
  LiveEnvChip,
  PreflightList,
  ServiceName,
} from "./parts"
import {
  approvalBlocker,
  decidedApprovals,
  pendingApprovals,
  preflightChecks,
  preflightSummary,
  repoName,
} from "./selectors"

/** Deployments waiting on a human as review cards, then recent decisions. */
export function ApprovalsTab() {
  const deployments = deploymentStore.use()
  const pending = pendingApprovals(deployments)
  const decided = decidedApprovals(deployments)

  if (!pending.length && !decided.length)
    return (
      <EmptyState
        title="Nothing awaiting approval"
        description="Deployments into protected environments wait here for a reviewer."
        icon={<ShieldCheckIcon />}
      />
    )

  return (
    <div className="flex flex-col gap-6">
      {pending.length === 0 ? (
        <EmptyState
          size="sm"
          title="Queue cleared"
          description="Every requested deployment has a decision."
          icon={<ShieldCheckIcon />}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {pending.map((d) => (
            <ApprovalCard key={d.id} deployment={d} />
          ))}
        </div>
      )}
      {decided.length > 0 && <DecidedList deployments={decided} />}
    </div>
  )
}

function ApprovalCard({ deployment: d }: { deployment: CicdDeployment }) {
  const actions = useEnvironmentActions()
  const env = environmentStore.use().find((e) => e.id === d.envId)
  const artifact = artifactStore.use().find((a) => a.id === d.artifactId)
  const run = runStore.use().find((r) => r.id === d.runId)
  const build = runStore.use().find((r) => r.id === artifact?.runId)
  const gates = gateStore.use()
  const freezes = freezeWindowStore.use()
  const checks =
    env && artifact
      ? preflightChecks({
          env,
          artifact,
          branch: build?.branch ?? run?.branch,
          changeNumber: d.changeNumber,
          gates,
          freezeWindows: freezes,
          at: engineNow(),
        }).filter((c) => c.id !== "approvals" && c.id !== "wait")
      : []
  const summary = preflightSummary(checks)
  const attention = checks.filter(
    (c) => c.state === "fail" || c.state === "warn"
  )
  const commit = run?.commit ?? build?.commit

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <ServiceName repoId={d.repoId} />
          <MonoTag value={d.version} />
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span>to</span>
          {env && <LiveEnvChip env={env} size="sm" />}
          <span>· {d.strategy}</span>
        </CardDescription>
        <CardAction>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-warning-text">
            <ClockIcon className="size-3.5" />
            <LiveDuration since={d.startedAt} />
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <section className="flex flex-col gap-2">
          <Eyebrow as="h3">What</Eyebrow>
          {commit && (
            <CommitRef
              sha={d.sha}
              message={commit.message}
              authorId={commit.authorId}
              className="w-full text-xs"
            />
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {d.commitsIncluded} commit{d.commitsIncluded === 1 ? "" : "s"}
            </span>
            {d.runId && (
              <span className="inline-flex items-center gap-1">
                run <RecordLink number={d.runId} auto />
              </span>
            )}
            {d.changeNumber && <RecordLink number={d.changeNumber} auto />}
            {(d.releaseId ?? run?.links.releaseId) && (
              <RecordLink
                number={(d.releaseId ?? run?.links.releaseId) as string}
                auto
              />
            )}
            <button
              type="button"
              onClick={() => actions.openDeployment(d.id)}
              className="ml-auto font-mono underline-offset-4 hover:text-foreground hover:underline"
            >
              {d.id}
            </button>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow as="h3">Checks</Eyebrow>
            <span className="flex items-center gap-2.5 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <CheckCircle2Icon className="size-3.5 text-success" />
                {summary.pass} pass
              </span>
              {summary.warn > 0 && (
                <span className="inline-flex items-center gap-1 text-warning-text">
                  <AlertTriangleIcon className="size-3.5" />
                  {summary.warn}
                </span>
              )}
              {summary.fail > 0 && (
                <span className="inline-flex items-center gap-1 text-danger-text">
                  <XCircleIcon className="size-3.5" />
                  {summary.fail} blocking
                </span>
              )}
            </span>
          </div>
          {attention.length > 0 ? (
            <PreflightList checks={attention} dense />
          ) : (
            <p className="text-xs text-muted-foreground">
              Lock, freeze window, branch rule and policy gates are all clear
              for {env?.name ?? "the target"}.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <Eyebrow as="h3">Sign-off</Eyebrow>
          <ApprovalProgress deployment={d} />
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex min-w-0 items-center gap-1.5">
              Requested by
              <UserChip
                userId={run?.trigger.actorId ?? d.deployedById}
                size="xs"
              />
            </span>
            {env && env.protection.approverGroupIds.length > 0 && (
              <span className="truncate">
                {approverGroupNames(env.protection.approverGroupIds).join(
                  " · "
                )}
              </span>
            )}
          </div>
        </section>

        <ApprovalActions deployment={d} className="pt-1" />
      </CardContent>
    </Card>
  )
}

/**
 * Approve / Reject for one waiting deployment, with the comment dialog. Used
 * by the review cards and the deployment sheet.
 */
export function ApprovalActions({
  deployment: d,
  className,
}: {
  deployment: CicdDeployment
  className?: string
}) {
  const env = environmentStore.use().find((e) => e.id === d.envId)
  const run = runStore.use().find((r) => r.id === d.runId)
  const [dialog, setDialog] = React.useState<"approve" | "reject" | null>(null)
  const [comment, setComment] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  // Keep the last mode while the dialog animates out.
  const [shown, setShown] = React.useState<"approve" | "reject">("approve")
  const blocker = approvalBlocker(d, env, run, currentUser.id)
  const approved = d.approvals.filter((a) => a.status === "Approved").length
  const remainingAfter = Math.max(0, d.requiredApprovals - approved - 1)
  const label = `${repoName(d.repoId)} ${d.version}`
  const commentValid = shown === "approve" || comment.trim().length >= 10

  const open = (mode: "approve" | "reject") => {
    setComment("")
    setTouched(false)
    setShown(mode)
    setDialog(mode)
  }

  function submit() {
    if (!commentValid) {
      setTouched(true)
      return
    }
    const decision = { comment: comment.trim() || undefined }
    const result =
      shown === "approve"
        ? approveDeployment(d.id, decision)
        : rejectDeployment(d.id, decision)
    setDialog(null)
    if (!result.ok) {
      toast.error(
        shown === "approve" ? "Approval refused" : "Rejection refused",
        { description: describeBlocked(result.blocked) }
      )
      return
    }
    const next = result.value
    if (shown === "reject")
      toast(`${label} rejected`, {
        description: `${d.id} is canceled${d.runId ? ` and ${d.runId} fails at its gate` : ""}. ${comment.trim()}`,
      })
    else if (next.status === "Waiting approval")
      toast.success(`Approval recorded for ${label}`, {
        description: `${remainingAfter} more approval${remainingAfter === 1 ? "" : "s"} needed before it deploys to ${env?.name ?? d.envId}.`,
      })
    else
      toast.success(`${label} approved`, {
        description: `The ${d.strategy.toLowerCase()} rollout to ${env?.name ?? d.envId} has started.`,
      })
  }

  return (
    <div className={cn("flex gap-2", className)}>
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex flex-1" />}>
          <Button
            size="sm"
            className="flex-1"
            disabled={Boolean(blocker)}
            onClick={() => open("approve")}
          >
            <CheckIcon /> Approve
          </Button>
        </TooltipTrigger>
        {blocker && <TooltipContent>{blocker}</TooltipContent>}
      </Tooltip>
      <Button
        size="sm"
        variant="outline"
        className="flex-1"
        onClick={() => open("reject")}
      >
        <XIcon /> Reject
      </Button>

      <AlertDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <AlertDialogContent className="data-[size=default]:sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {shown === "approve" ? "Approve" : "Reject"} {label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {shown === "approve"
                ? remainingAfter > 0
                  ? `Your approval is recorded; ${remainingAfter} more ${remainingAfter === 1 ? "is" : "are"} needed before it deploys to ${env?.name}.`
                  : `This is the last approval needed: the ${d.strategy.toLowerCase()} rollout to ${env?.name} starts${env?.protection.waitTimerMin ? ` after the ${env.protection.waitTimerMin} min wait timer` : " immediately"}.`
                : `The deployment is canceled${d.runId ? `, ${d.runId} fails at its approval gate and downstream jobs are skipped` : ""}. This cannot be undone; a new request is needed to deploy.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field data-invalid={touched && !commentValid ? true : undefined}>
            <FieldLabel htmlFor={`${d.id}-comment`}>
              {shown === "approve" ? "Comment (optional)" : "Reason"}
            </FieldLabel>
            <Textarea
              id={`${d.id}-comment`}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={touched && !commentValid ? true : undefined}
              placeholder={
                shown === "approve"
                  ? "e.g. Staging soak looks clean"
                  : "e.g. Error rate on staging is above baseline"
              }
              className="min-h-16"
            />
            {touched && !commentValid ? (
              <FieldError>
                Give at least 10 characters so the requester knows what to fix.
              </FieldError>
            ) : (
              <FieldDescription>
                Stored with the decision and in the audit log.
              </FieldDescription>
            )}
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={shown === "reject" ? "destructive" : "default"}
              onClick={submit}
            >
              {shown === "approve" ? (
                <>
                  <CheckIcon /> Approve
                </>
              ) : (
                <>
                  <XIcon /> Reject deployment
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function DecidedList({ deployments }: { deployments: CicdDeployment[] }) {
  const actions = useEnvironmentActions()
  const envs = environmentStore.use()
  return (
    <section className="flex flex-col gap-2">
      <Eyebrow as="h3">Recently decided</Eyebrow>
      <ul className="divide-y rounded-xl bg-card text-sm ring-1 ring-foreground/10">
        {deployments.map((d) => {
          const env = envs.find((e) => e.id === d.envId)
          const last = [...d.approvals]
            .filter((a) => a.status !== "Pending")
            .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))[0]
          const rejected = last?.status === "Rejected"
          return (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => actions.openDeployment(d.id)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted/40"
              >
                <span className="font-mono text-xs text-muted-foreground">
                  {d.id}
                </span>
                <ServiceName repoId={d.repoId} />
                <MonoTag value={d.version} />
                {env && <LiveEnvChip env={env} size="sm" />}
                <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
                  {last && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs",
                        rejected ? "text-danger-text" : "text-muted-foreground"
                      )}
                    >
                      {rejected ? (
                        <XCircleIcon className="size-3.5" />
                      ) : (
                        <CheckCircle2Icon className="size-3.5 text-success" />
                      )}
                      {rejected ? "Rejected by" : "Approved by"}
                      <UserChip userId={last.userId} size="xs" />
                      {last.at && (
                        <TimeAgo
                          iso={last.at}
                          className="text-muted-foreground"
                        />
                      )}
                    </span>
                  )}
                  <DeploymentStatusBadge status={d.status} size="sm" />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
