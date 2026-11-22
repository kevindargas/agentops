"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  ArrowRightIcon,
  LightbulbIcon,
  RotateCcwIcon,
  SearchCheckIcon,
  TerminalIcon,
} from "lucide-react"

import { RecordLink } from "@/components/shared/record-link"
import { Eyebrow } from "@/components/shared/eyebrow"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  getRunJob,
  isRunActive,
  poolIdForLabel,
  type LogLevel,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"

import {
  BranchChip,
  CommitRef,
  FailureBadge,
  RunStatusIcon,
  TimeAgo,
} from "../kit"
import { flakyTestStore, gateStore, runStore } from "../store"
import {
  failureExcerpt,
  isTransientFailure,
  lastGreenRun,
  similarFailures,
} from "./selectors"
import type { RunNav } from "./use-run-nav"

const excerptText: Record<LogLevel, string> = {
  info: "text-foreground/85",
  cmd: "font-semibold text-foreground",
  warn: "text-warning-text",
  error: "text-danger-text",
  debug: "text-muted-foreground",
}

const inlineLink =
  "font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"

/** Cause and next step, written from what the run recorded about the failure. */
function useInsight(run: PipelineRun, job: RunJob | undefined) {
  const gates = gateStore.use()
  const flaky = flakyTestStore.use()
  const failure = run.failure
  if (!failure) return undefined
  const gate = gates.find((g) => g.id === failure.gateId)
  const failedTest = run.tests?.failedTests.find(
    (t) => t.name === failure.testName
  )
  const flakyTest = flaky.find((t) => t.id === failedTest?.flakyTestId)
  const rejection = job?.manual
    ? job.approvals.find((a) => a.status === "Rejected")
    : undefined

  if (rejection)
    return {
      cause: (
        <>
          {getUser(rejection.userId)?.name ?? rejection.userId} rejected the
          manual gate
          {rejection.comment ? <>: “{rejection.comment}”</> : "."} Nothing in
          the pipeline itself broke.
        </>
      ),
      next: (
        <>
          Address the reviewer&apos;s concern, then re-run the pipeline to
          request approval again. Re-running the failed jobs alone reopens the
          gate on the same version.
        </>
      ),
    }

  switch (failure.category) {
    case "Test failure":
      return {
        cause: (
          <>
            <span className="font-mono text-xs text-foreground">
              {failure.testName ?? "A test"}
            </span>{" "}
            fails on this commit and not on the last green run, so the change
            under test is the first suspect.
          </>
        ),
        next: (
          <>
            Reproduce it locally
            {failedTest ? (
              <>
                {" "}
                from{" "}
                <span className="font-mono text-xs text-foreground">
                  {failedTest.file}
                </span>
              </>
            ) : null}{" "}
            and push a fix. A re-run will fail the same way, because the
            assertion is deterministic.
          </>
        ),
      }
    case "Flaky test":
      return {
        cause: flakyTest ? (
          <>
            <span className="font-mono text-xs text-foreground">
              {flakyTest.name}
            </span>{" "}
            is a known flake: it failed {flakyTest.flakeRatePct}% of its last 30
            runs without a code change. This failure is very likely unrelated to
            the commit.
          </>
        ) : (
          <>
            The failing test passes and fails on the same code. This failure is
            very likely unrelated to the commit.
          </>
        ),
        next: (
          <>
            Re-run the failed jobs.{" "}
            {flakyTest ? (
              <>
                If it keeps blocking merges,{" "}
                <Link
                  href={`/cicd/tests?test=${flakyTest.id}`}
                  className={inlineLink}
                >
                  quarantine {flakyTest.id}
                </Link>{" "}
                until its owner fixes it.
              </>
            ) : (
              <>
                Check{" "}
                <Link href="/cicd/tests" className={inlineLink}>
                  Test insights
                </Link>{" "}
                for its history.
              </>
            )}
          </>
        ),
      }
    case "Build error":
      return {
        cause: (
          <>
            The build step exited with code {failure.exitCode}. The compiler or
            the dependency resolver rejected this commit; the first error line
            in the excerpt names the file.
          </>
        ),
        next: (
          <>
            Fix the error and push. A re-run repeats it, because nothing in the
            environment changed between attempts.
          </>
        ),
      }
    case "Infrastructure":
      return {
        cause: (
          <>
            The runner or its network failed underneath the job
            {job?.runnerId ? (
              <>
                {" "}
                (
                <Link
                  href={`/cicd/runners?runner=${job.runnerId}`}
                  className={cn(inlineLink, "font-mono text-xs")}
                >
                  {job.runnerId}
                </Link>
                )
              </>
            ) : null}
            . The code under test did not get a verdict.
          </>
        ),
        next: (
          <>
            Re-run the failed jobs; they are expected to pass on a healthy
            runner. If it repeats, check the{" "}
            <Link
              href={`/cicd/runners?pool=${poolIdForLabel(job?.runnerLabel ?? "")}`}
              className={inlineLink}
            >
              runner pool
            </Link>
            .
          </>
        ),
      }
    case "Timeout":
      return {
        cause: (
          <>
            The job hit its {job?.timeoutMin ?? "configured"} minute limit and
            was killed. Typical runs of this job finish well inside it, so
            something hung or a dependency was slow.
          </>
        ),
        next: (
          <>
            Re-run the failed jobs. If it times out again, look at{" "}
            <Link href="/cicd/tests?tab=performance" className={inlineLink}>
              the slowest tests
            </Link>{" "}
            before raising the timeout.
          </>
        ),
      }
    case "Policy gate":
      return {
        cause: (
          <>
            The policy gate{" "}
            {gate ? (
              <Link
                href={`/cicd/controls?gate=${gate.id}`}
                className={inlineLink}
              >
                {gate.name}
              </Link>
            ) : (
              "in the verify job"
            )}{" "}
            refused this run. The pipeline worked as designed; the change did
            not meet the rule.
          </>
        ),
        next: (
          <>
            {gate?.id === "gate-freeze-window" ? (
              <>
                Wait for the freeze window to end, or attach a change request
                that has an exception on{" "}
                <Link href="/cicd/controls?tab=freezes" className={inlineLink}>
                  Controls
                </Link>
                .
              </>
            ) : (
              <>
                Resolve what the gate reports, or ask its owner for a time-boxed
                exemption on{" "}
                <Link
                  href={
                    gate ? `/cicd/controls?gate=${gate.id}` : "/cicd/controls"
                  }
                  className={inlineLink}
                >
                  Controls
                </Link>
                .
              </>
            )}{" "}
            A re-run without either fails again.
          </>
        ),
      }
    case "Eval gate":
      return {
        cause: (
          <>
            The golden-set evaluation scored below the release threshold. The
            regressed cases are listed in the excerpt.
          </>
        ),
        next: (
          <>
            {run.links.evalRunId ? (
              <>
                Open <RecordLink number={run.links.evalRunId} auto size="sm" />{" "}
                and compare the regressed cases with the previous version
              </>
            ) : (
              <>Compare the regressed cases with the previous version</>
            )}
            . Fix the prompt or model change; a re-run scores the same build the
            same way.
          </>
        ),
      }
  }
}

/**
 * What went wrong, in one card: the failing job and step, the log lines that
 * say so, a likely cause, the next step, and whether this pipeline has failed
 * this way before.
 */
export function FailureAnalysis({
  run,
  nav,
  onRerunFailed,
}: {
  run: PipelineRun
  nav: RunNav
  onRerunFailed: () => void
}) {
  const runs = runStore.use()
  const failure = run.failure
  const job = failure ? getRunJob(run, failure.jobId) : undefined
  const insight = useInsight(run, job)
  if (!failure || !insight) return null

  const step = job?.steps.find((s) => s.id === failure.stepId)
  const excerpt = failureExcerpt(run)
  const firstError = excerpt.find((l) => l.level === "error") ?? excerpt[0]
  const similar = similarFailures(run, runs)
  const recent = runs
    .filter((r) => r.pipelineId === run.pipelineId && r.id !== run.id)
    .slice(0, 20)
  const recentSame = recent.filter(
    (r) => r.failure?.category === failure.category
  ).length
  const green = lastGreenRun(run, runs)
  const transient = isTransientFailure(failure.category) && !job?.manual
  const retried = runs.some((r) => r.retryOf === run.id)

  return (
    <Card className="ring-destructive/25">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <SearchCheckIcon className="size-4 text-muted-foreground" />
          Failure analysis
          <FailureBadge category={failure.category} size="sm" />
        </CardTitle>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            onClick={() => nav.openJob(failure.jobId, firstError?.n)}
          >
            <TerminalIcon /> Open log
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-pretty">{failure.message}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            Failed in
            <button
              type="button"
              onClick={() => nav.openJob(failure.jobId, firstError?.n)}
              className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {job?.name ?? failure.jobId}
            </button>
            {step && (
              <>
                <ArrowRightIcon className="size-3" aria-hidden />
                <span className="text-foreground">{step.name}</span>
              </>
            )}
            <span className="font-mono">· exit code {failure.exitCode}</span>
          </p>
        </div>

        {excerpt.length > 0 && (
          <div className="overflow-hidden rounded-lg border">
            <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5">
              <Eyebrow as="span">
                Key lines · {step?.name ?? "failing step"}
              </Eyebrow>
              <span className="font-mono text-2xs text-muted-foreground">
                {run.id}/{failure.jobId}
              </span>
            </div>
            <ol className="overflow-x-auto py-1.5 font-mono text-xs leading-5">
              {excerpt.map((l) => (
                <li
                  key={l.n}
                  className={cn(
                    "flex w-max min-w-full border-l-2 border-l-transparent pr-3",
                    l.level === "error" &&
                      "border-l-destructive bg-destructive/10"
                  )}
                >
                  <a
                    href={`?tab=logs&job=${failure.jobId}&line=${l.n}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey) return
                      e.preventDefault()
                      nav.openJob(failure.jobId, l.n)
                    }}
                    aria-label={`Open the log at line ${l.n}`}
                    className="w-11 shrink-0 pr-3 text-right text-muted-foreground/70 tabular-nums outline-none select-none hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
                  >
                    {l.n}
                  </a>
                  <span className={cn("whitespace-pre", excerptText[l.level])}>
                    {l.level === "cmd" && (
                      <span aria-hidden className="mr-1.5 text-brand">
                        $
                      </span>
                    )}
                    {l.text}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Eyebrow className="flex items-center gap-1.5">
              <SearchCheckIcon className="size-3.5" /> Likely cause
            </Eyebrow>
            <p className="text-sm text-pretty text-muted-foreground">
              {insight.cause}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Eyebrow className="flex items-center gap-1.5">
              <LightbulbIcon className="size-3.5" /> Suggested next step
            </Eyebrow>
            <p className="text-sm text-pretty text-muted-foreground">
              {insight.next}
            </p>
            {transient && !isRunActive(run) && (
              <div className="pt-1">
                {retried ? (
                  <p className="text-xs text-muted-foreground">
                    Already retried; use the attempt switcher in the header.
                  </p>
                ) : (
                  <Button size="sm" onClick={onRerunFailed}>
                    <RotateCcwIcon /> Re-run failed jobs
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <Eyebrow>Has this happened before?</Eyebrow>
            <p className="text-xs text-muted-foreground">
              {recentSame
                ? `${recentSame} of the ${recent.length} most recent other runs of this pipeline failed with ${failure.category.toLowerCase()}`
                : `None of the ${recent.length} most recent other runs of this pipeline failed this way`}
            </p>
          </div>
          {similar.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border/70">
              {similar.map(({ run: r, sameCause }) => (
                <li
                  key={r.id}
                  className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 py-2 text-sm"
                >
                  <RunStatusIcon status={r.status} className="size-3.5" />
                  <Link
                    href={`/cicd/runs/${r.id}`}
                    className="shrink-0 font-mono text-xs font-medium underline-offset-4 hover:underline"
                  >
                    #{r.number}
                    {r.attempt > 1 ? `.${r.attempt}` : ""}
                  </Link>
                  <BranchChip
                    branch={r.branch}
                    pullRequest={r.pullRequest?.number}
                    className="max-w-40"
                  />
                  <span className="min-w-0 flex-1 basis-40 truncate text-xs text-muted-foreground">
                    {r.failure?.message}
                  </span>
                  {sameCause && (
                    <span className="shrink-0 rounded-sm bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-danger-text">
                      {failure.testName ? "same test" : "same gate"}
                    </span>
                  )}
                  <TimeAgo
                    iso={r.finishedAt ?? r.queuedAt}
                    className="shrink-0 text-xs text-muted-foreground"
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No earlier run of this pipeline failed with the same category in
              the last 30 days. This is new.
            </p>
          )}
          {green && (
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-muted-foreground">
              Last green run
              <Link
                href={`/cicd/runs/${green.id}`}
                className="font-mono font-medium text-foreground underline-offset-4 hover:underline"
              >
                #{green.number}
              </Link>
              {green.branch !== run.branch && (
                <BranchChip branch={green.branch} className="max-w-32" />
              )}
              <TimeAgo iso={green.finishedAt ?? green.queuedAt} />
              <CommitRef
                sha={green.commit.sha}
                message={green.commit.message}
                className="max-w-72 text-xs"
              />
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
