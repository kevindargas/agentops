"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  CheckCheckIcon,
  ChevronsUpDownIcon,
  ShieldOffIcon,
  ShieldPlusIcon,
} from "lucide-react"

import { Sparkline } from "@/components/charts/sparkline"
import { CopyButton } from "@/components/shared/copy-button"
import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { MetricTile } from "@/components/shared/metric-tile"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge, StatusDot } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  getPipeline,
  type FlakyTest,
  type PipelineRun,
  type TestOutcome,
} from "@/lib/data/cicd"
import { formatMs } from "@/lib/format"
import {
  BranchChip,
  FailureBadge,
  RunStatusIcon,
  TimeAgo,
} from "@/features/cicd/kit"

import { changeOwner } from "./flaky-table"
import { OwnerPicker } from "./owner-picker"
import {
  formatSpan,
  outcomeCounts,
  repoName,
  rollingFlakeRate,
  timeLostSec,
} from "./selectors"

/**
 * Detail sheet for one flaky test, driven by `?test=<tst-id>`: how often it
 * flakes and whether that is getting worse, what the failure looks like, and
 * the runs it cost.
 */
export function FlakySheet({
  open,
  test,
  missingId,
  runs,
  onClose,
  onQuarantine,
  onUnquarantine,
  onFix,
}: {
  open: boolean
  test?: FlakyTest
  missingId?: string
  runs: PipelineRun[]
  onClose: () => void
  onQuarantine: (t: FlakyTest) => void
  onUnquarantine: (t: FlakyTest) => void
  onFix: (t: FlakyTest) => void
}) {
  const focusRef = React.useRef<HTMLDivElement>(null)
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        initialFocus={focusRef}
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        <div ref={focusRef} tabIndex={-1} className="sr-only">
          Flaky test details
        </div>
        {test ? (
          <FlakySheetContent
            test={test}
            runs={runs}
            onQuarantine={onQuarantine}
            onUnquarantine={onUnquarantine}
            onFix={onFix}
          />
        ) : (
          <>
            <SheetHeader className="border-b px-6 py-5">
              <SheetTitle>Test not on the flaky list</SheetTitle>
              <SheetDescription>
                <span className="font-mono text-xs">{missingId}</span> is not a
                known flaky test.
              </SheetDescription>
            </SheetHeader>
            <SheetBody>
              <EmptyState
                size="sm"
                title="Nothing to show"
                description="It may have been marked fixed in this session."
              />
            </SheetBody>
            <SheetFooterActions />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

const outcomeText: Record<TestOutcome, string> = {
  pass: "Passed",
  flaky: "Passed on retry",
  fail: "Failed",
  skip: "Skipped",
}

/** Same marks as the kit's `OutcomeStrip`, stretched to the sheet width. */
const outcomeMark: Record<TestOutcome, string> = {
  pass: "h-full bg-success/40 dark:bg-success/45",
  fail: "h-full bg-destructive",
  flaky: "h-full bg-warning [clip-path:polygon(0_0,100%_22%,100%_100%,0_100%)]",
  skip: "h-1.5 bg-muted-foreground/40",
}

/**
 * The 30 executions at full width, so single failures are easy to place.
 * Shape carries the outcome as well as colour: a flake is notched, a skip is
 * a short stub. Each cell names its position and outcome on hover.
 */
function OutcomeHistory({ outcomes }: { outcomes: TestOutcome[] }) {
  const counts = outcomeCounts(outcomes)
  return (
    <div
      role="img"
      aria-label={`Last ${outcomes.length} executions: ${counts.pass} passed, ${counts.flaky} passed on retry, ${counts.fail} failed, ${counts.skip} skipped`}
      className="flex h-9 items-end gap-[3px]"
    >
      {outcomes.map((o, i) => (
        <span
          key={i}
          title={`Execution ${i + 1} of ${outcomes.length}: ${outcomeText[o]}`}
          className="flex h-full min-w-0 flex-1 items-end"
        >
          <span className={cn("w-full rounded-[2px]", outcomeMark[o])} />
        </span>
      ))}
    </div>
  )
}

const legend = [
  { key: "pass", label: "Passed", tone: "success" },
  { key: "flaky", label: "Passed on retry", tone: "warning" },
  { key: "fail", label: "Failed", tone: "danger" },
  { key: "skip", label: "Skipped", tone: "muted" },
] as const

function FlakySheetContent({
  test,
  runs,
  onQuarantine,
  onUnquarantine,
  onFix,
}: {
  test: FlakyTest
  runs: PipelineRun[]
  onQuarantine: (t: FlakyTest) => void
  onUnquarantine: (t: FlakyTest) => void
  onFix: (t: FlakyTest) => void
}) {
  const pipeline = getPipeline(test.pipelineId)
  const counts = outcomeCounts(test.outcomes)
  const rolling = rollingFlakeRate(test.outcomes)
  const first = rolling[0] ?? 0
  const last = rolling[rolling.length - 1] ?? 0
  const affected = test.affectedRunIds
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is PipelineRun => Boolean(r))
  const lost = timeLostSec(test, runs)

  return (
    <>
      <SheetHeader className="gap-2 border-b px-6 py-5">
        <div className="flex flex-wrap items-center gap-1.5 pr-8">
          <span className="font-mono text-xs font-medium text-muted-foreground">
            {test.id}
          </span>
          <StateBadge
            state={test.quarantined ? "Quarantined" : "Gating"}
            tone={test.quarantined ? undefined : "neutral"}
            size="sm"
          />
          <span className="text-xs text-muted-foreground">
            {test.suite} suite
          </span>
        </div>
        <SheetTitle className="pr-8 font-mono text-sm leading-snug break-words">
          {test.name}
        </SheetTitle>
        <SheetDescription className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={`/cicd/pipelines/${test.pipelineId}`}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {pipeline?.name ?? test.pipelineId}
          </Link>
          <span>·</span>
          <span className="font-mono text-xs">{repoName(test.repoId)}</span>
          <span>·</span>
          <span className="min-w-0 font-mono text-xs break-all">
            {test.file}
          </span>
        </SheetDescription>
      </SheetHeader>

      <SheetBody className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricTile
            label="Flake rate"
            value={test.flakeRatePct.toFixed(1)}
            unit="%"
            tone={
              test.quarantined
                ? "muted"
                : test.flakeRatePct >= 10
                  ? "danger"
                  : test.flakeRatePct >= 5
                    ? "warning"
                    : undefined
            }
            hint="Last 30 days"
          />
          <MetricTile
            label="Time lost"
            value={formatSpan(lost)}
            hint={
              test.quarantined
                ? "Not accruing in quarantine"
                : `${affected.length} retried jobs`
            }
          />
          <MetricTile
            label="Avg duration"
            value={formatMs(test.avgDurationMs)}
            hint="Per execution"
          />
          <MetricTile
            label="Last failed"
            value={<TimeAgo iso={test.lastFailed} />}
            hint={
              <>
                First seen <TimeAgo iso={test.firstSeen} />
              </>
            }
          />
        </div>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <Eyebrow as="h3">Last 30 executions</Eyebrow>
            <p className="text-xs text-muted-foreground">Oldest to newest</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-4">
            <OutcomeHistory outcomes={test.outcomes} />
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {legend.map((l) => (
                <li
                  key={l.key}
                  className={cn(
                    "flex items-center gap-1.5",
                    counts[l.key] === 0 && "opacity-50"
                  )}
                >
                  <StatusDot tone={l.tone} pulse={false} />
                  {l.label}
                  <span className="font-medium text-foreground tabular-nums">
                    {counts[l.key]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <Eyebrow as="h3">Flake rate trend</Eyebrow>
            <p className="text-xs text-muted-foreground">
              Rolling window of 10 executions
            </p>
          </div>
          <div className="flex items-center gap-4 rounded-lg border p-4">
            <div className="flex shrink-0 flex-col text-xs text-muted-foreground">
              <span>Then</span>
              <span className="text-sm font-medium text-foreground tabular-nums">
                {first.toFixed(0)}%
              </span>
            </div>
            <Sparkline
              data={rolling}
              color={
                last > first + 5
                  ? "var(--destructive)"
                  : last < first - 5
                    ? "var(--success)"
                    : "var(--chart-1)"
              }
              baseline={test.flakeRatePct}
              domain={[0, Math.max(50, ...rolling)]}
              className="h-14 min-w-0 flex-1"
            />
            <div className="flex shrink-0 flex-col text-right text-xs text-muted-foreground">
              <span>Now</span>
              <span className="text-sm font-medium text-foreground tabular-nums">
                {last.toFixed(0)}%
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {last > first + 5
              ? "Getting worse: the newest window flakes more than the oldest."
              : last < first - 5
                ? "Improving: the newest window flakes less than the oldest."
                : "Steady: no clear direction across the last 30 executions."}{" "}
            The hairline is the 30-day rate of {test.flakeRatePct.toFixed(1)}%.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow as="h3">Failure sample</Eyebrow>
            <CopyButton value={test.failureMessage} />
          </div>
          <pre className="max-h-48 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-danger-text">
            {test.failureMessage}
          </pre>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <Eyebrow as="h3">Affected runs</Eyebrow>
            <p className="text-xs text-muted-foreground">
              Failed on it, or passed only on a retry
            </p>
          </div>
          {affected.length === 0 ? (
            <p className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground">
              No retained run was affected by this test.
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {affected.map((run) => (
                <li key={run.id}>
                  <Link
                    href={`/cicd/runs/${run.id}`}
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <RunStatusIcon status={run.status} className="size-3.5" />
                    <span className="font-mono text-xs font-medium">
                      #{run.number}
                    </span>
                    <BranchChip
                      branch={run.branch}
                      pullRequest={run.pullRequest?.number}
                    />
                    {run.failure?.testName === test.name ? (
                      <FailureBadge category={run.failure.category} size="sm" />
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        needed a retry
                      </span>
                    )}
                    <TimeAgo
                      iso={run.queuedAt}
                      className="ml-auto text-xs text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Eyebrow as="h3">Owner</Eyebrow>
            <UserChip userId={test.ownerId} size="sm" showTitle />
          </div>
          <OwnerPicker
            value={test.ownerId}
            onChange={(id) => changeOwner(test, id)}
            align="end"
          >
            <Button variant="outline" size="sm">
              Reassign <ChevronsUpDownIcon />
            </Button>
          </OwnerPicker>
        </section>
      </SheetBody>

      <SheetFooterActions
        cancelLabel="Close"
        tertiary={
          <Button variant="ghost" onClick={() => onFix(test)}>
            <CheckCheckIcon /> Mark fixed
          </Button>
        }
        primary={
          test.quarantined ? (
            <Button onClick={() => onUnquarantine(test)}>
              <ShieldPlusIcon /> Return to gating
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onQuarantine(test)}>
              <ShieldOffIcon /> Quarantine
            </Button>
          )
        }
      />
    </>
  )
}
