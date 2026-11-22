"use client"

import * as React from "react"
import Link from "next/link"
import { CheckIcon, ShieldAlertIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import {
  approveGate,
  cancelRun,
  describeBlocked,
  rejectGate,
} from "@/features/cicd/engine"
import { BranchChip, CommitRef, EnvChip, MonoTag } from "@/features/cicd/kit"
import {
  activeFreezeFor,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type Pipeline,
  type PipelineRun,
} from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"

import { waitingGate } from "@/lib/data/cicd"

const runLabel = (run: PipelineRun, pipeline?: Pipeline) =>
  `${pipeline?.name ?? run.pipelineId} #${run.number}`

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 py-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
        {children}
      </dd>
    </div>
  )
}

/**
 * Decide the gate a run is parked at: approve (optionally with a note) or
 * reject with a reason. Both go through the engine, so the run, its
 * deployment and every count on the page follow.
 */
export function GateDialog({
  run,
  pipeline,
  environments,
  freezeWindows,
  onClose,
}: {
  /** The waiting run, or undefined to keep the dialog closed. */
  run: PipelineRun | undefined
  pipeline?: Pipeline
  environments: CicdEnvironment[]
  freezeWindows: CicdFreezeWindow[]
  onClose: () => void
}) {
  const [comment, setComment] = React.useState("")
  const [rejecting, setRejecting] = React.useState(false)
  const gate = run ? waitingGate(run) : undefined
  const open = Boolean(run && gate)
  const env = environments.find((e) => e.id === gate?.environmentId)
  const approved = gate?.approvals.filter((a) => a.status === "Approved") ?? []
  const required = gate?.requiredApprovals ?? 0
  const alreadyApproved = approved.some((a) => a.userId === currentUser.id)
  const selfApproval =
    Boolean(env?.protection.preventSelfApproval) &&
    Boolean(run) &&
    (run?.trigger.actorId === currentUser.id ||
      run?.commit.authorId === currentUser.id)
  const blockedReason = alreadyApproved
    ? "You have already approved this gate. It needs another approver."
    : selfApproval
      ? `${env?.name} does not allow the person who triggered the change to approve it.`
      : undefined
  const reasonValid = comment.trim().length >= 10

  const close = () => {
    setComment("")
    setRejecting(false)
    onClose()
  }

  const approve = () => {
    if (!run || !gate) return
    const label = runLabel(run, pipeline)
    const result = approveGate(run.id, gate.id, {
      comment: comment.trim() || undefined,
    })
    if (!result.ok) {
      toast.error(`Could not approve ${label}`, {
        description: describeBlocked(result.blocked),
      })
      return
    }
    if (result.value.opened)
      toast.success(`Gate opened on ${label}`, {
        description: `${run.version ?? "The build"} is now deploying${env ? ` to ${env.name}` : ""}.`,
      })
    else {
      const left =
        required -
        (getGateApprovals(result.value.run, gate.id) ?? approved.length + 1)
      toast.success(`Approval recorded on ${label}`, {
        description: `${left} more approval${left === 1 ? "" : "s"} needed before the gate opens.`,
      })
    }
    close()
  }

  const reject = () => {
    if (!run || !gate || !reasonValid) return
    const label = runLabel(run, pipeline)
    const result = rejectGate(run.id, gate.id, { comment: comment.trim() })
    if (!result.ok) {
      toast.error(`Could not reject ${label}`, {
        description: describeBlocked(result.blocked),
      })
      return
    }
    toast.success(`Rejected ${label}`, {
      description:
        "The run failed, the jobs behind the gate were skipped and its deployment was canceled.",
    })
    close()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-md">
        {run && gate && (
          <>
            <DialogHeader>
              <DialogTitle>
                {rejecting
                  ? `Reject ${run.version ?? "this change"}${env ? ` for ${env.name}` : ""}?`
                  : `Ship ${run.version ?? "this change"}${env ? ` to ${env.name}` : ""}?`}
              </DialogTitle>
              <DialogDescription>
                {rejecting
                  ? "Rejecting fails the run, skips every job behind the gate and cancels the deployment."
                  : required - approved.length > 1
                    ? `This gate needs ${required} approvals. Yours is recorded and the run keeps waiting for the rest.`
                    : `Your approval opens the gate "${gate.name}" and the deploy job starts on the next free runner.`}
              </DialogDescription>
            </DialogHeader>

            <dl className="divide-y rounded-lg border bg-muted/30 px-3 text-sm">
              <Row label="Run">
                <Link
                  href={`/cicd/runs/${run.id}`}
                  className="truncate font-medium underline-offset-4 hover:underline"
                >
                  {runLabel(run, pipeline)}
                </Link>
                {run.version && <MonoTag value={run.version} />}
              </Row>
              {env && (
                <Row label="Environment">
                  <EnvChip
                    name={env.name}
                    tier={env.tier}
                    locked={Boolean(env.lock)}
                    frozen={Boolean(activeFreezeFor(env.id, freezeWindows))}
                  />
                </Row>
              )}
              <Row label="Change">
                <BranchChip
                  branch={run.branch}
                  pullRequest={run.pullRequest?.number}
                />
                <CommitRef
                  sha={run.commit.sha}
                  message={run.commit.message}
                  className="min-w-0"
                />
              </Row>
              <Row label="Requested by">
                <UserChip
                  userId={run.trigger.actorId ?? run.commit.authorId}
                  size="xs"
                />
              </Row>
              <Row label="Approvals">
                <span className="text-xs tabular-nums">
                  {approved.length} of {required}
                </span>
                {approved.map((a) => (
                  <UserChip key={a.userId} userId={a.userId} size="xs" />
                ))}
              </Row>
              {(run.links.changeNumber || run.links.releaseId) && (
                <Row label="Linked">
                  {run.links.changeNumber && (
                    <RecordLink auto number={run.links.changeNumber} />
                  )}
                  {run.links.releaseId && (
                    <RecordLink auto number={run.links.releaseId} />
                  )}
                </Row>
              )}
            </dl>

            {blockedReason && !rejecting && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning-text">
                <ShieldAlertIcon className="mt-px size-3.5 shrink-0" />
                {blockedReason}
              </p>
            )}

            <Field
              data-invalid={
                rejecting && comment.length > 0 && !reasonValid
                  ? true
                  : undefined
              }
            >
              <FieldLabel htmlFor="cicd-gate-comment">
                {rejecting ? "Reason" : "Note (optional)"}
              </FieldLabel>
              <Textarea
                id="cicd-gate-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  rejecting
                    ? "e.g. Canary error rate is still above the rollout threshold"
                    : "e.g. Verified the staging soak and the eval gate"
                }
                className="min-h-16"
              />
              {rejecting && comment.length > 0 && !reasonValid ? (
                <FieldError>
                  Give at least 10 characters so the author knows what to fix.
                </FieldError>
              ) : (
                <FieldDescription>
                  Stored with the decision in the audit log.
                </FieldDescription>
              )}
            </Field>

            <DialogFooter className="gap-2">
              {rejecting ? (
                <>
                  <Button variant="outline" onClick={() => setRejecting(false)}>
                    Back
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={!reasonValid}
                    onClick={reject}
                  >
                    <XIcon /> Reject and fail the run
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setRejecting(true)}
                    className="sm:mr-auto"
                  >
                    <XIcon /> Reject
                  </Button>
                  <Button variant="ghost" onClick={close}>
                    Not now
                  </Button>
                  <Button disabled={Boolean(blockedReason)} onClick={approve}>
                    <CheckIcon /> Approve
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function getGateApprovals(run: PipelineRun, gateId: string) {
  for (const stage of run.stages)
    for (const job of stage.jobs)
      if (job.id === gateId)
        return job.approvals.filter((a) => a.status === "Approved").length
  return undefined
}

/** Confirmation for canceling a run in flight. */
export function CancelRunDialog({
  run,
  pipeline,
  onClose,
}: {
  run: PipelineRun | undefined
  pipeline?: Pipeline
  onClose: () => void
}) {
  const confirm = () => {
    if (!run) return
    const label = runLabel(run, pipeline)
    const result = cancelRun(run.id)
    if (result.ok)
      toast.success(`Canceled ${label}`, {
        description:
          run.status === "Queued"
            ? "It was removed from the queue before any job started."
            : "Running jobs were stopped and their runners released.",
      })
    else
      toast.error(`Could not cancel ${label}`, {
        description: describeBlocked(result.blocked),
      })
    onClose()
  }
  return (
    <AlertDialog
      open={Boolean(run)}
      onOpenChange={(next) => !next && onClose()}
    >
      <AlertDialogContent>
        {run && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Cancel {runLabel(run, pipeline)}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {run.status === "Waiting approval"
                  ? "The run stops at its gate, the pending deployment is canceled and nothing ships. You can re-run it later from the run page."
                  : run.status === "Queued"
                    ? "The run leaves the queue without starting. You can re-run it later from the run page."
                    : "Jobs that are running stop now, the rest are skipped and the runners go back to the pool. Work already finished is kept."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep running</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={confirm}>
                Cancel run
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
