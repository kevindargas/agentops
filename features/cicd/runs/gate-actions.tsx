"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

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
import {
  runJobs,
  type CicdEnvironment,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"
import { currentUser, getUser } from "@/lib/data/users"

import { approveGate, describeBlocked, rejectGate } from "../engine"
import { EnvChip } from "../kit"
import { environmentStore } from "../store"
import { runLabel } from "./run-actions"

/** Whether the signed-in user may decide a gate, and why not when they may not. */
export function gateEligibility(
  run: PipelineRun,
  job: RunJob,
  env: CicdEnvironment | undefined,
  userId: string
) {
  if (job.status !== "Waiting approval")
    return { allowed: false, reason: "This gate is not waiting on a decision." }
  if (job.approvals.some((a) => a.userId === userId))
    return {
      allowed: false,
      reason: "You already approved this gate. It needs another approver.",
    }
  if (
    env?.protection.preventSelfApproval &&
    (run.trigger.actorId === userId || run.commit.authorId === userId)
  )
    return {
      allowed: false,
      reason: `${env.name} does not allow self-approval, and you triggered this run or authored its commit.`,
    }
  return { allowed: true, reason: undefined }
}

/** Jobs that start once the gate opens, in order. */
function downstreamOf(run: PipelineRun, gate: RunJob) {
  const jobs = runJobs(run)
  const reached = new Set([gate.id])
  for (const j of jobs)
    if (j.needs.some((id) => reached.has(id))) reached.add(j.id)
  return jobs.filter((j) => reached.has(j.id) && j.id !== gate.id)
}

/**
 * Approve and Reject for a manual gate, with their confirmation dialogs.
 * Both go through the engine; a refusal (self-approval, already decided) is
 * shown as an error toast with the engine's reason.
 */
export function GateActions({
  run,
  job,
  size = "default",
  className,
}: {
  run: PipelineRun
  job: RunJob
  size?: "default" | "sm"
  className?: string
}) {
  const env = environmentStore.use().find((e) => e.id === job.environmentId)
  const [mode, setMode] = React.useState<"approve" | "reject" | null>(null)
  const [comment, setComment] = React.useState("")
  const [touched, setTouched] = React.useState(false)

  const { allowed, reason } = gateEligibility(run, job, env, currentUser.id)
  const approved = job.approvals.filter((a) => a.status === "Approved").length
  const remainingAfter = Math.max(0, job.requiredApprovals - approved - 1)
  const downstream = downstreamOf(run, job)
  const commentValid = comment.trim().length >= 10

  function openDialog(next: "approve" | "reject") {
    setComment("")
    setTouched(false)
    setMode(next)
  }

  function approve() {
    const result = approveGate(run.id, job.id, {
      comment: comment.trim() || undefined,
    })
    setMode(null)
    if (!result.ok) {
      toast.error("Approval refused", {
        description: describeBlocked(result.blocked),
      })
      return
    }
    if (result.value.opened)
      toast.success(`Gate opened on ${runLabel(run)}`, {
        description: `Your approval was the last one needed. ${downstream[0]?.name ?? "The next job"} starts now${env ? ` for ${env.name}` : ""}.`,
      })
    else
      toast.success("Approval recorded", {
        description: `${approved + 1} of ${job.requiredApprovals} approvals. The run keeps waiting for ${remainingAfter} more.`,
      })
  }

  function reject() {
    if (!commentValid) {
      setTouched(true)
      return
    }
    const result = rejectGate(run.id, job.id, { comment: comment.trim() })
    setMode(null)
    if (!result.ok) {
      toast.error("Rejection refused", {
        description: describeBlocked(result.blocked),
      })
      return
    }
    toast(`Rejected "${job.name}"`, {
      description: `${runLabel(run)} failed at the gate and ${downstream.length} downstream ${downstream.length === 1 ? "job was" : "jobs were"} skipped. Your reason is on the audit trail.`,
    })
  }

  return (
    <>
      <span className={cn("inline-flex items-center gap-2", className)}>
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex" />}>
            <Button
              size={size}
              disabled={!allowed}
              onClick={() => openDialog("approve")}
            >
              <CheckIcon /> Approve
            </Button>
          </TooltipTrigger>
          {reason && (
            <TooltipContent className="max-w-64">{reason}</TooltipContent>
          )}
        </Tooltip>
        <Button
          size={size}
          variant="outline"
          onClick={() => openDialog("reject")}
        >
          <XIcon /> Reject
        </Button>
      </span>

      <AlertDialog
        open={mode !== null}
        onOpenChange={(o) => !o && setMode(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {mode === "reject"
                ? `Reject "${job.name}"?`
                : `Approve "${job.name}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {mode === "reject"
                ? `${runLabel(run)} fails at this gate. ${downstream.length ? `${downstream.map((j) => j.name).join(", ")} will be skipped` : "Nothing after it runs"}${env ? `, and the deployment waiting on ${env.name} is canceled` : ""}. To ship this version later, re-run the pipeline.`
                : remainingAfter > 0
                  ? `Your approval is recorded as ${approved + 1} of ${job.requiredApprovals}. The gate stays closed until ${remainingAfter} more ${remainingAfter === 1 ? "person approves" : "people approve"}.`
                  : `Yours is the last approval needed. The gate opens and ${downstream.length ? downstream.map((j) => j.name).join(", ") : "the remaining jobs"} will run${env ? ` against ${env.name}` : ""}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
            {env && <EnvChip name={env.name} tier={env.tier} size="sm" />}
            {run.version && (
              <span className="font-mono text-foreground">{run.version}</span>
            )}
            <span className="text-muted-foreground">
              {approved} of {job.requiredApprovals} approved
            </span>
            {job.approvals.map((a) => (
              <UserChip key={a.userId} userId={a.userId} size="xs" />
            ))}
          </div>

          <Field data-invalid={mode === "reject" && touched && !commentValid}>
            <FieldLabel htmlFor="gate-comment">
              {mode === "reject" ? "Reason" : "Comment (optional)"}
            </FieldLabel>
            <Textarea
              id="gate-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              placeholder={
                mode === "reject"
                  ? "Eval regression on refund cases is not understood yet"
                  : "Checked the staging smoke results"
              }
              aria-invalid={mode === "reject" && touched && !commentValid}
            />
            {mode === "reject" && touched && !commentValid ? (
              <FieldError>
                Give at least 10 characters; this becomes the audit reason.
              </FieldError>
            ) : (
              <FieldDescription>
                Stored on the gate and in the audit log as{" "}
                {getUser(currentUser.id)?.name ?? "you"}.
              </FieldDescription>
            )}
          </Field>

          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            {mode === "reject" ? (
              <AlertDialogAction variant="destructive" onClick={reject}>
                <XIcon /> Reject and fail run
              </AlertDialogAction>
            ) : (
              <AlertDialogAction onClick={approve}>
                <CheckIcon /> Approve
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
