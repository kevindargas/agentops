import { toast } from "sonner"

import {
  getPipeline,
  getPipelineRun,
  isRunActive,
  reservedRunIds,
  runJobs,
  type PipelineRun,
} from "@/lib/data/cicd"

import { cancelRun, describeBlocked, rerunRun } from "../engine"

/**
 * Run actions shared by the Runs list and the run record. Every state change
 * goes through the engine; these wrappers only add the truthful toast.
 */

/** "support-triage CI #697", with the attempt when it is a retry. */
export function runLabel(run: PipelineRun) {
  const name = getPipeline(run.pipelineId)?.name ?? run.pipelineId
  return `${name} #${run.number}${run.attempt > 1 ? ` (attempt ${run.attempt})` : ""}`
}

/**
 * Whether `/cicd/runs/<id>` exists. Seeded runs and the ids reserved for this
 * session are prerendered; anything past the reserve has no page.
 */
export function runHasPage(id: string) {
  return Boolean(getPipelineRun(id)) || reservedRunIds().includes(id)
}

type Open = (href: string) => void

function openAction(run: PipelineRun, open?: Open) {
  return open && runHasPage(run.id)
    ? { label: "Open run", onClick: () => open(`/cicd/runs/${run.id}`) }
    : undefined
}

/** Cancel one run. Returns the canceled run, or `undefined` when refused. */
export function cancelRunWithToast(run: PipelineRun) {
  const inFlight = runJobs(run).filter((j) => j.status === "Running").length
  const result = cancelRun(run.id)
  if (!result.ok) {
    toast.error("Could not cancel the run", {
      description: describeBlocked(result.blocked),
    })
    return undefined
  }
  toast(`Canceled ${runLabel(run)}`, {
    description: inFlight
      ? `${inFlight} running ${inFlight === 1 ? "job was" : "jobs were"} stopped and the runners released. Jobs that had not started are skipped.`
      : "Nothing was running yet; the jobs that had not started are skipped.",
  })
  return result.value
}

/** Retry a finished run as a new attempt. Returns the new run when started. */
export function rerunWithToast(
  run: PipelineRun,
  opts: { failedOnly?: boolean; open?: Open } = {}
) {
  const result = rerunRun(run.id, { failedOnly: opts.failedOnly })
  if (!result.ok) {
    toast.error("Could not re-run", {
      description: describeBlocked(result.blocked),
    })
    return undefined
  }
  const next = result.value
  const reused = runJobs(next).filter((j) => j.reusedFromRunId).length
  toast.success(`Attempt ${next.attempt} of ${runLabel(run)} queued`, {
    description: opts.failedOnly
      ? `${next.id} re-runs the failed jobs and keeps ${reused} that already passed.`
      : `${next.id} runs every job again on the same commit.`,
    action: openAction(next, opts.open),
  })
  return next
}

/** Cancel every active run in a selection; says how many were left alone. */
export function cancelManyWithToast(runs: PipelineRun[]) {
  const active = runs.filter(isRunActive)
  const done = active.filter((r) => cancelRun(r.id).ok).length
  const skipped = runs.length - done
  if (!done) {
    toast("Nothing to cancel", {
      description: "Every selected run has already finished.",
    })
    return 0
  }
  toast(`Canceled ${done} ${done === 1 ? "run" : "runs"}`, {
    description: skipped
      ? `${skipped} selected ${skipped === 1 ? "run was" : "runs were"} already finished and left as they are.`
      : "Their runners are released and the remaining jobs are skipped.",
  })
  return done
}

/** Retry every finished run in a selection; active ones are left alone. */
export function rerunManyWithToast(runs: PipelineRun[]) {
  // Oldest first, so the newest retry ends up on top of the list.
  const finished = [...runs.filter((r) => !isRunActive(r))].reverse()
  const started = finished.filter((r) => rerunRun(r.id).ok).length
  const skipped = runs.length - started
  if (!started) {
    toast("Nothing to re-run", {
      description:
        "Every selected run is still in flight. Cancel it or wait for it to finish.",
    })
    return 0
  }
  toast.success(`Queued ${started} ${started === 1 ? "retry" : "retries"}`, {
    description: skipped
      ? `${skipped} selected ${skipped === 1 ? "run is" : "runs are"} still in flight and ${skipped === 1 ? "was" : "were"} left alone.`
      : "Each one is a new attempt on the same commit, at the top of the list.",
  })
  return started
}
