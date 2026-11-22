"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  ChevronRightIcon,
  CircleCheckIcon,
  FlaskConicalIcon,
  ShuffleIcon,
  TerminalIcon,
} from "lucide-react"

import { RecordSection } from "@/components/record/record-section"
import { EmptyState } from "@/components/shared/empty-state"
import { MetricTile } from "@/components/shared/metric-tile"
import { Button } from "@/components/ui/button"
import {
  flattenJobLog,
  getJobLog,
  getTestProfile,
  isRunActive,
  runJobs,
  type FailedTest,
  type PipelineRun,
} from "@/lib/data/cicd"
import { formatNumber } from "@/lib/format"

import { MeterRing, SegmentBar, StatusIcon, formatSeconds } from "../../kit"
import { flakyTestStore, runStore } from "../../store"
import { previousCoverage } from "../selectors"
import type { RunNav } from "../use-run-nav"

/** Where a failed test shows up in the job logs, for "open in log". */
function findInLogs(run: PipelineRun, test: FailedTest) {
  const jobs = runJobs(run).filter(
    (j) => j.kind === "test" || j.kind === "integration"
  )
  const ordered = [
    ...jobs.filter((j) => j.id === run.failure?.jobId),
    ...jobs.filter((j) => j.id !== run.failure?.jobId),
  ]
  for (const job of ordered) {
    const hit = flattenJobLog(getJobLog(run, job.id)).find((l) =>
      l.text.includes(test.name)
    )
    if (hit) return { jobId: job.id, line: hit.n }
  }
  return undefined
}

function FailedTestRow({
  run,
  test,
  defaultOpen,
  nav,
}: {
  run: PipelineRun
  test: FailedTest
  defaultOpen: boolean
  nav: RunNav
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const flaky = flakyTestStore.use().find((t) => t.id === test.flakyTestId)
  const where = findInLogs(run, test)
  const panelId = React.useId()
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90"
            )}
            aria-hidden
          />
          <StatusIcon
            status="Failed"
            glyph={flaky ? "soft-failed" : undefined}
            decorative
            className="size-3.5 shrink-0"
          />
          <span className="min-w-0">
            <span
              className="block truncate font-mono text-xs font-medium text-foreground"
              title={test.name}
            >
              {test.name}
            </span>
            <span className="block truncate font-mono text-2xs text-muted-foreground">
              {test.file} · {test.suite}
            </span>
          </span>
        </button>
        {flaky && (
          <Link
            href={`/cicd/tests?test=${flaky.id}`}
            className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md border border-warning/35 bg-warning/15 px-1.5 text-2xs font-medium text-warning-text outline-none hover:bg-warning/25 focus-visible:ring-2 focus-visible:ring-ring/50"
            title={`Known flaky test ${flaky.id}: fails ${flaky.flakeRatePct}% of runs${flaky.quarantined ? ", quarantined" : ""}`}
          >
            <ShuffleIcon className="size-3" />
            Flaky · {flaky.flakeRatePct}%
            {flaky.quarantined ? " · quarantined" : ""}
          </Link>
        )}
        {where && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => nav.openJob(where.jobId, where.line)}
          >
            <TerminalIcon /> Log line {where.line}
          </Button>
        )}
      </div>
      {open && (
        <pre
          id={panelId}
          className="mb-3 ml-5.5 overflow-x-auto rounded-md border-l-2 border-l-destructive bg-destructive/10 px-3 py-2 font-mono text-xs leading-5 text-danger-text"
        >
          {test.error}
        </pre>
      )}
    </li>
  )
}

/** Test results of a run: totals, coverage against the threshold, failures first. */
export function TestsTab({ run, nav }: { run: PipelineRun; nav: RunNav }) {
  const runs = runStore.use()
  const tests = run.tests
  if (!tests) {
    const hasTestJobs = runJobs(run).some(
      (j) => j.kind === "test" || j.kind === "integration"
    )
    return (
      <EmptyState
        icon={<FlaskConicalIcon />}
        title={
          hasTestJobs && isRunActive(run)
            ? "Tests have not reported yet"
            : hasTestJobs
              ? "No test results"
              : "This pipeline does not run tests"
        }
        description={
          hasTestJobs && isRunActive(run)
            ? "Results appear here when the test jobs finish."
            : hasTestJobs
              ? "The test jobs did not get far enough to write a report."
              : "It ships an artifact that was tested by the build pipeline. Open the run that built it from the Artifacts tab."
        }
        action={
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/cicd/tests" />}
          >
            Open Test insights
          </Button>
        }
      />
    )
  }

  const total = tests.passed + tests.failed + tests.skipped + tests.flaky
  const profile = getTestProfile(run.pipelineId)
  const threshold = profile?.coverageThreshold
  const previous = previousCoverage(run, runs)
  const delta = previous
    ? Math.round((tests.coveragePct - previous.pct) * 10) / 10
    : undefined
  const belowThreshold =
    threshold !== undefined && tests.coveragePct < threshold
  // Failures that are not known flakes first: those need a code change.
  const failed = [...tests.failedTests].sort(
    (a, b) => Number(Boolean(a.flakyTestId)) - Number(Boolean(b.flakyTestId))
  )

  return (
    <div className="flex flex-col gap-6">
      <RecordSection
        title="Results"
        description={`${formatNumber(total)} tests in ${formatSeconds(tests.durationSec)} of runner time${profile ? ` · ${profile.framework}` : ""}`}
        action={
          <Button
            variant="ghost"
            size="sm"
            render={<Link href="/cicd/tests" />}
          >
            Test insights
          </Button>
        }
      >
        <div className="grid items-center gap-x-8 gap-y-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 flex-col gap-4">
            <SegmentBar
              size="lg"
              legend
              ariaLabel="Test outcomes"
              formatValue={(v) => formatNumber(v)}
              segments={[
                { label: "Passed", value: tests.passed, tone: "success" },
                { label: "Failed", value: tests.failed, tone: "danger" },
                { label: "Flaky", value: tests.flaky, tone: "warning" },
                { label: "Skipped", value: tests.skipped, tone: "muted" },
              ]}
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile
                label="Passed"
                value={formatNumber(tests.passed)}
                hint={`${((tests.passed / Math.max(1, total)) * 100).toFixed(1)}% of all`}
              />
              <MetricTile
                label="Failed"
                value={tests.failed}
                tone={tests.failed ? "danger" : undefined}
                hint={tests.failed ? "Blocks the run" : "None"}
              />
              <MetricTile
                label="Flaky"
                value={tests.flaky}
                tone={tests.flaky ? "warning" : undefined}
                hint={tests.flaky ? "Passed on retry" : "None"}
              />
              <MetricTile
                label="Skipped"
                value={tests.skipped}
                hint="Marked skip or quarantined"
              />
            </div>
          </div>
          <div className="flex items-center gap-4 md:flex-col md:items-center md:gap-2 md:border-l md:pl-8">
            <MeterRing
              value={tests.coveragePct}
              size={88}
              target={threshold}
              tone={belowThreshold ? "danger" : "success"}
              label={`Line coverage ${tests.coveragePct}%${threshold !== undefined ? `, threshold ${threshold}%` : ""}`}
              caption="coverage"
            />
            <div className="flex flex-col gap-0.5 text-xs md:items-center md:text-center">
              {delta !== undefined && previous && (
                <span
                  className={cn(
                    "font-medium tabular-nums",
                    delta > 0
                      ? "text-success-text"
                      : delta < 0
                        ? "text-danger-text"
                        : "text-muted-foreground"
                  )}
                >
                  {delta > 0 ? "+" : delta < 0 ? "−" : "±"}
                  {Math.abs(delta).toFixed(1)} pt vs{" "}
                  <Link
                    href={`/cicd/runs/${previous.run.id}?tab=tests`}
                    className="font-mono underline-offset-4 hover:underline"
                  >
                    #{previous.run.number}
                  </Link>
                </span>
              )}
              {threshold !== undefined && (
                <span className="text-muted-foreground">
                  {belowThreshold ? "Below" : "Meets"} the {threshold}%
                  threshold
                </span>
              )}
            </div>
          </div>
        </div>
      </RecordSection>

      <RecordSection
        title="Failed tests"
        count={failed.length}
        description={
          failed.length
            ? "Deterministic failures first. Known flakes link to their history."
            : undefined
        }
      >
        {failed.length ? (
          <ul className="-my-2 flex flex-col divide-y divide-border/70">
            {failed.map((t, i) => (
              <FailedTestRow
                key={`${t.file}:${t.name}`}
                run={run}
                test={t}
                defaultOpen={i === 0}
                nav={nav}
              />
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheckIcon className="size-4 text-success" />
            All {formatNumber(tests.passed)} executed tests passed
            {tests.flaky
              ? `; ${tests.flaky} needed a retry and ${tests.flaky === 1 ? "is" : "are"} counted as flaky.`
              : "."}
          </p>
        )}
      </RecordSection>
    </div>
  )
}
