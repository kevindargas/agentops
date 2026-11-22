"use client"

import * as React from "react"
import { cn } from "cn"
import { BanIcon, LockIcon, LockOpenIcon, Undo2Icon } from "lucide-react"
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
  Dialog,
  DialogClose,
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { currentDeploymentsByRepo } from "@/lib/data/cicd"

import {
  describeBlocked,
  lockEnvironment,
  rollbackEnvironment,
  unlockEnvironment,
} from "../engine"
import { LiveDuration, MonoTag, TimeAgo, shortSha } from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  runStore,
} from "../store"
import { useLatched, type RollbackRequest } from "./actions"
import { driftBetween, repoName, rollbackTargets } from "./selectors"

const lockReasons = [
  "Investigating an incident; hold all deployments.",
  "Load test in progress; keep the version stable.",
  "Database migration running; no rollouts until it completes.",
]

/* -------------------------------------------------------------------------- */
/* Lock / unlock                                                               */
/* -------------------------------------------------------------------------- */

/** Lock an environment with a reason, or confirm unlocking a locked one. */
export function LockDialog({
  envId,
  onClose,
}: {
  envId: string | null
  onClose: () => void
}) {
  const env = environmentStore.use().find((e) => e.id === envId)
  // Keep showing the mode the dialog opened in while it animates out.
  const [mode, setMode] = React.useState<"lock" | "unlock">("lock")
  const [seenId, setSeenId] = React.useState<string | null>(null)
  if (envId !== seenId) {
    setSeenId(envId)
    if (envId && env) setMode(env.lock ? "unlock" : "lock")
  }

  return (
    <>
      <Dialog
        open={Boolean(env) && mode === "lock"}
        onOpenChange={(o) => !o && onClose()}
      >
        <DialogContent className="sm:max-w-md">
          {env && <LockForm key={env.id} envId={env.id} onClose={onClose} />}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={Boolean(env) && mode === "unlock"}
        onOpenChange={(o) => !o && onClose()}
      >
        <AlertDialogContent className="sm:max-w-md">
          {env && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Unlock {env.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Deployments can start again immediately. Deploy jobs that were
                  held in the queue by the lock begin on the next tick.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {env.lock && (
                <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <UserChip userId={env.lock.lockedById} size="xs" />
                    <span className="text-muted-foreground">
                      locked for <LiveDuration since={env.lock.since} />
                    </span>
                  </div>
                  <p className="text-muted-foreground">{env.lock.reason}</p>
                </div>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel>Keep locked</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    const result = unlockEnvironment(env.id)
                    onClose()
                    if (result.ok)
                      toast.success(`${env.name} unlocked`, {
                        description: "Deployments into it can start again.",
                      })
                    else
                      toast.error("Could not unlock", {
                        description: describeBlocked(result.blocked),
                      })
                  }}
                >
                  <LockOpenIcon /> Unlock
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function LockForm({ envId, onClose }: { envId: string; onClose: () => void }) {
  const env = environmentStore.use().find((e) => e.id === envId)
  const deployments = deploymentStore.use()
  const [reason, setReason] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  if (!env) return null
  const valid = reason.trim().length >= 10
  const inFlight = deployments.filter(
    (d) => d.envId === env.id && d.status === "In progress"
  ).length
  const waiting = deployments.filter(
    (d) => d.envId === env.id && d.status === "Waiting approval"
  ).length

  function submit() {
    if (!env) return
    if (!valid) {
      setTouched(true)
      return
    }
    const result = lockEnvironment(env.id, { reason: reason.trim() })
    onClose()
    if (result.ok)
      toast.success(`${env.name} locked`, {
        description:
          "Promotions, pipeline deploy jobs and rollbacks are refused until it is unlocked.",
      })
    else
      toast.error("Could not lock", {
        description: describeBlocked(result.blocked),
      })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Lock {env.name}</DialogTitle>
        <DialogDescription>
          Nothing deploys into a locked environment: promotions and rollbacks
          are refused and pipeline deploy jobs wait in the queue.
          {inFlight > 0 &&
            ` ${inFlight} rollout${inFlight === 1 ? "" : "s"} already in progress will finish.`}
          {waiting > 0 &&
            ` ${waiting} deployment${waiting === 1 ? "" : "s"} waiting on approval cannot be approved until it is unlocked.`}
        </DialogDescription>
      </DialogHeader>
      <Field data-invalid={touched && !valid ? true : undefined}>
        <FieldLabel htmlFor="lock-reason">Reason</FieldLabel>
        <Textarea
          id="lock-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={touched && !valid ? true : undefined}
          placeholder="Why is this environment off limits?"
          className="min-h-20"
        />
        {touched && !valid ? (
          <FieldError>
            Give at least 10 characters; the reason is shown wherever the
            environment appears.
          </FieldError>
        ) : (
          <FieldDescription>
            Shown on the lane, in pre-flight checks and in the audit log.
          </FieldDescription>
        )}
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {lockReasons.map((r) => (
          <Button
            key={r}
            variant="outline"
            size="xs"
            className="h-auto max-w-full py-1 text-left whitespace-normal"
            onClick={() => setReason(r)}
          >
            {r}
          </Button>
        ))}
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button onClick={submit}>
          <LockIcon /> Lock environment
        </Button>
      </DialogFooter>
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Rollback                                                                    */
/* -------------------------------------------------------------------------- */

/** Roll one service of an environment back to an earlier good deployment. */
export function RollbackDialog({
  request,
  onClose,
}: {
  request: RollbackRequest | null
  onClose: () => void
}) {
  const shown = useLatched(request)
  return (
    <AlertDialog open={request !== null} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
        {shown && (
          <RollbackForm
            key={`${shown.envId}:${shown.repoId ?? ""}:${shown.deploymentId ?? ""}`}
            request={shown}
            onClose={onClose}
          />
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function RollbackForm({
  request,
  onClose,
}: {
  request: RollbackRequest
  onClose: () => void
}) {
  const env = environmentStore.use().find((e) => e.id === request.envId)
  const deployments = deploymentStore.use()
  const artifacts = artifactStore.use()
  const runs = runStore.use()
  const services = currentDeploymentsByRepo(request.envId, deployments).map(
    (d) => d.repoId
  )
  const preselected = deployments.find((d) => d.id === request.deploymentId)
  const [repoId, setRepoId] = React.useState(
    preselected?.repoId ??
      request.repoId ??
      services.find(
        (id) => rollbackTargets(request.envId, id, deployments).targets.length
      ) ??
      services[0] ??
      ""
  )
  const { current, targets } = rollbackTargets(
    request.envId,
    repoId,
    deployments
  )
  const [targetId, setTargetId] = React.useState(request.deploymentId ?? "")
  const [reason, setReason] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  if (!env) return null

  const target = targets.find((d) => d.id === targetId) ?? targets[0]
  const valid = reason.trim().length >= 10
  const drift =
    current && target
      ? driftBetween(repoId, current.artifactId, target.artifactId, artifacts)
      : undefined
  const reverted = drift?.kind === "ahead" ? drift.commits : undefined
  const serviceItems = services.map((id) => ({
    value: id,
    label: repoName(id),
  }))

  function submit() {
    if (!env || !target || !current) return
    if (!valid) {
      setTouched(true)
      return
    }
    const result = rollbackEnvironment(env.id, target.id, {
      reason: reason.trim(),
    })
    if (!result.ok) {
      toast.error("Rollback refused", {
        description: describeBlocked(result.blocked),
      })
      return
    }
    onClose()
    toast.success(`${env.name} is rolling back`, {
      description: `${repoName(repoId)} returns from ${current.version} to ${target.version} as ${result.value.id}; ${current.id} is marked Rolled back.`,
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Roll back {env.name}</AlertDialogTitle>
        <AlertDialogDescription>
          Redeploys an earlier build of one service. A rollback is the emergency
          path: it skips approvals, freeze windows and policy gates, and is
          recorded in the audit log.
        </AlertDialogDescription>
      </AlertDialogHeader>

      <div className="flex min-w-0 flex-col gap-4">
        {services.length > 1 && (
          <Field>
            <FieldLabel htmlFor="rollback-service">Service</FieldLabel>
            <Select
              value={repoId}
              onValueChange={(v) => {
                if (!v) return
                setRepoId(String(v))
                setTargetId("")
              }}
              items={serviceItems}
            >
              <SelectTrigger id="rollback-service" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {serviceItems.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {!current || targets.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            {current
              ? `${repoName(repoId)} has no earlier successful deployment in ${env.name} to return to.`
              : `Nothing is deployed in ${env.name} yet.`}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Return to</span>
              <RadioGroup
                value={target?.id}
                onValueChange={(v) => setTargetId(String(v))}
                aria-label="Deployment to return to"
                className="max-h-44 grid-cols-[minmax(0,1fr)] gap-0 divide-y divide-border/70 overflow-y-auto rounded-lg border"
              >
                {targets.slice(0, 8).map((d) => {
                  const run = runs.find((r) => r.id === d.runId)
                  return (
                    <label
                      key={d.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs hover:bg-muted/40",
                        d.id === target?.id && "bg-muted/40"
                      )}
                    >
                      <RadioGroupItem value={d.id} />
                      <MonoTag value={d.version} className="shrink-0" />
                      <span className="shrink-0 font-mono text-muted-foreground">
                        {shortSha(d.sha)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {run?.commit.message ?? d.note ?? ""}
                      </span>
                      <TimeAgo
                        iso={d.finishedAt ?? d.startedAt}
                        className="shrink-0 text-muted-foreground"
                      />
                    </label>
                  )
                })}
              </RadioGroup>
            </div>

            {target && (
              <ul className="flex flex-col gap-1 rounded-lg border bg-muted/30 px-3 py-2.5 text-xs">
                <li className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{repoName(repoId)}</span>
                  <MonoTag value={current.version} />
                  <span className="text-muted-foreground">goes back to</span>
                  <MonoTag value={target.version} />
                </li>
                <li className="text-muted-foreground">
                  {reverted
                    ? `${reverted} commit${reverted === 1 ? " is" : "s are"} taken out of ${env.name}.`
                    : "The earlier build replaces the current one."}{" "}
                  {current.id} is marked Rolled back and a new{" "}
                  {target.strategy.toLowerCase()} deployment starts right away.
                </li>
              </ul>
            )}

            <Field data-invalid={touched && !valid ? true : undefined}>
              <FieldLabel htmlFor="rollback-reason">Reason</FieldLabel>
              <Textarea
                id="rollback-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={touched && !valid ? true : undefined}
                placeholder="e.g. Error rate doubled after the rollout"
                className="min-h-16"
              />
              {touched && !valid && (
                <FieldError>
                  Give at least 10 characters so the next person knows why.
                </FieldError>
              )}
            </Field>
          </>
        )}

        {env.lock && (
          <p className="flex items-start gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-xs">
            <BanIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            <span>
              <span className="font-medium">{env.name} is locked. </span>A
              rollback never skips a lock: unlock the environment first.
            </span>
          </p>
        )}
      </div>

      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          disabled={!target || !current || Boolean(env.lock)}
          onClick={submit}
        >
          <Undo2Icon /> Roll back{target ? ` to ${target.version}` : ""}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
