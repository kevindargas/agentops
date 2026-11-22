"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowDownToLineIcon,
  ArrowUpCircleIcon,
  PauseIcon,
  PlayIcon,
  RotateCwIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"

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
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { RUNNER_VERSION, type PipelineRun, type Runner } from "@/lib/data/cicd"

import {
  currentJobOf,
  displayStatus,
  drainRunner,
  isOutdated,
  pauseRunner,
  removeRunner,
  resumeRunner,
  updateRunner,
  type FleetActionResult,
  type RunnerDisplayStatus,
} from "./fleet"

/** Toast the outcome of a fleet action, truthfully. */
export function report(result: FleetActionResult) {
  if (result.ok)
    toast.success(result.title, { description: result.description })
  else toast.error(result.title, { description: result.description })
  return result.ok
}

export interface RunnerAction {
  id: "drain" | "pause" | "resume" | "update" | "remove"
  label: string
  icon: LucideIcon
  /** Why the action is unavailable; the control is disabled when set. */
  disabledReason?: string
  destructive?: boolean
  run: () => void
}

/**
 * The actions that make sense for a runner in its current state, in a fixed
 * order, each either runnable or disabled with the reason. The table menu
 * and the runner sheet both render from this list.
 */
export function runnerActions(
  runner: Runner,
  status: RunnerDisplayStatus,
  onRemove: (id: string) => void
): RunnerAction[] {
  const out: RunnerAction[] = []
  if (status === "Busy" || status === "Idle")
    out.push({
      id: "drain",
      label: "Drain",
      icon: ArrowDownToLineIcon,
      run: () => report(drainRunner(runner.id)),
    })
  if (status === "Busy" || status === "Idle")
    out.push({
      id: "pause",
      label: "Pause",
      icon: PauseIcon,
      disabledReason:
        status === "Busy"
          ? "It has a job. Drain it to stop it after that job."
          : undefined,
      run: () => report(pauseRunner(runner.id)),
    })
  if (status === "Draining")
    out.push({
      id: "resume",
      label: "Cancel drain",
      icon: PlayIcon,
      run: () => report(resumeRunner(runner.id)),
    })
  if (status === "Paused")
    out.push({
      id: "resume",
      label: "Resume",
      icon: PlayIcon,
      run: () => report(resumeRunner(runner.id)),
    })
  if (status === "Offline")
    out.push({
      id: "resume",
      label: "Restart",
      icon: RotateCwIcon,
      run: () => report(resumeRunner(runner.id)),
    })
  if (isOutdated(runner.version))
    out.push({
      id: "update",
      label: `Update to ${RUNNER_VERSION}`,
      icon: ArrowUpCircleIcon,
      disabledReason:
        status === "Busy" || status === "Draining"
          ? "The agent is replaced between jobs."
          : status === "Provisioning"
            ? "Wait until it is online."
            : undefined,
      run: () => report(updateRunner(runner.id)),
    })
  out.push({
    id: "remove",
    label: "Remove",
    icon: Trash2Icon,
    destructive: true,
    run: () => onRemove(runner.id),
  })
  return out
}

/**
 * Confirm removing a runner. A runner that holds a job cannot be removed
 * unless the operator ticks the force box, which cancels the run.
 */
export function RemoveRunnerDialog({
  runner,
  runs,
  paused,
  poolName,
  remaining,
  onOpenChange,
  onRemoved,
}: {
  runner: Runner | null
  runs: PipelineRun[]
  paused: string[]
  poolName: string
  /** Online runners left in the pool after the removal. */
  remaining: number
  onOpenChange: (open: boolean) => void
  onRemoved?: (id: string) => void
}) {
  const [force, setForce] = React.useState(false)
  const current = runner ? currentJobOf(runner, runs) : undefined
  const status = runner ? displayStatus(runner, paused) : "Offline"
  const blocked = Boolean(current) && !force

  return (
    <AlertDialog
      open={runner !== null}
      onOpenChange={(o) => {
        if (!o) setForce(false)
        onOpenChange(o)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {runner?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The registration is deleted and {poolName} is left with {remaining}{" "}
            online runner{remaining === 1 ? "" : "s"}.{" "}
            {remaining === 0
              ? "Jobs that target this pool will queue until another runner registers."
              : status === "Offline" || status === "Paused"
                ? "It is not taking jobs, so nothing in flight is affected."
                : "Jobs it would have taken go to the remaining runners."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {current && (
          <div className="space-y-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <p className="text-warning-text">
              It is running{" "}
              <span className="font-medium">{current.job.name}</span> for{" "}
              <Link
                href={`/cicd/runs/${current.run.id}`}
                className="font-medium underline underline-offset-4"
              >
                {current.pipelineName} #{current.run.number}
              </Link>
              . Drain it to let the job finish, or force the removal.
            </p>
            <div className="flex items-start gap-2">
              <Checkbox
                id="force-remove"
                checked={force}
                onCheckedChange={(v) => setForce(v === true)}
                className="mt-0.5"
              />
              <Label
                htmlFor="force-remove"
                className="text-sm leading-snug font-normal"
              >
                Force: cancel run {current.run.id} and remove the runner now
              </Label>
            </div>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={blocked}
            onClick={() => {
              if (!runner) return
              if (report(removeRunner(runner.id, force))) onRemoved?.(runner.id)
              setForce(false)
              onOpenChange(false)
            }}
          >
            <Trash2Icon />
            {current && force ? "Cancel run and remove" : "Remove runner"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
