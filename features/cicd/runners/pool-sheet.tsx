"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, PlusIcon, RotateCcwIcon } from "lucide-react"

import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { GroupChip } from "@/components/shared/user-chip"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  runnerSummary,
  type PipelineRun,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"
import { formatCost } from "@/lib/format"

import { MonoTag, formatSeconds } from "../kit"
import { CapacityGrid } from "./capacity-grid"
import {
  estimateScaling,
  saveScaling,
  scalingConfigOf,
  type ScalingConfig,
  type ScalingEstimate,
} from "./fleet"
import { poolKindIcon, poolSpec } from "./pools-board"
import { report } from "./runner-actions"

/** Pool capacity and autoscaling editor, opened through `?pool=`. */
export function PoolSheet({
  pool,
  members,
  runs,
  paused,
  onOpenChange,
  onOpenRunner,
  onRegister,
}: {
  pool: RunnerPool | null
  members: Runner[]
  runs: PipelineRun[]
  paused: string[]
  onOpenChange: (open: boolean) => void
  onOpenRunner: (id: string) => void
  onRegister: (poolId: string) => void
}) {
  return (
    <Sheet open={pool !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {pool && (
          <PoolSheetBody
            key={pool.id}
            pool={pool}
            members={members}
            runs={runs}
            paused={paused}
            onClose={() => onOpenChange(false)}
            onOpenRunner={onOpenRunner}
            onRegister={onRegister}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

const sameConfig = (a: ScalingConfig, b: ScalingConfig) =>
  a.min === b.min &&
  a.max === b.max &&
  a.scaleUpQueueDepth === b.scaleUpQueueDepth &&
  a.idleTimeoutMin === b.idleTimeoutMin

function PoolSheetBody({
  pool,
  members,
  runs,
  paused,
  onClose,
  onOpenRunner,
  onRegister,
}: {
  pool: RunnerPool
  members: Runner[]
  runs: PipelineRun[]
  paused: string[]
  onClose: () => void
  onOpenRunner: (id: string) => void
  onRegister: (poolId: string) => void
}) {
  const KindIcon = poolKindIcon[pool.kind]
  const summary = runnerSummary(members)
  const selfHosted = pool.kind === "Self-hosted"
  const saved = scalingConfigOf(pool, members)
  const fixedSize = Math.max(1, members.length)

  const [enabled, setEnabled] = React.useState(Boolean(pool.autoscale))
  const [draft, setDraft] = React.useState<ScalingConfig>(
    pool.autoscale ?? {
      min: Math.max(1, Math.floor(fixedSize / 2)),
      max: fixedSize + 2,
      scaleUpQueueDepth: 2,
      idleTimeoutMin: 10,
    }
  )

  const effective: ScalingConfig = enabled
    ? draft
    : {
        min: fixedSize,
        max: fixedSize,
        scaleUpQueueDepth: 1,
        idleTimeoutMin: 0,
      }
  const baseline = estimateScaling(pool, saved)
  const projected = estimateScaling(pool, effective)
  const dirty =
    enabled !== Boolean(pool.autoscale) ||
    (enabled && !sameConfig(draft, saved))

  const set = (patch: Partial<ScalingConfig>) =>
    setDraft((d) => {
      const next = { ...d, ...patch }
      if (patch.min !== undefined && next.min > next.max) next.max = next.min
      if (patch.max !== undefined && next.max < next.min) next.min = next.max
      return next
    })

  const save = () => {
    if (report(saveScaling(pool.id, enabled ? draft : undefined))) onClose()
  }
  const reset = () => {
    setEnabled(Boolean(pool.autoscale))
    if (pool.autoscale) setDraft(pool.autoscale)
  }

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <Badge variant="outline" className="gap-1 text-muted-foreground">
            <KindIcon className="size-3" />
            {pool.kind}
          </Badge>
          {pool.labels.map((l, i) => (
            <MonoTag key={l} value={l} copyable={i === 0} />
          ))}
        </div>
        <SheetTitle className="text-lg leading-tight">{pool.name}</SheetTitle>
        <SheetDescription>{pool.description}</SheetDescription>
      </SheetHeader>

      <SheetBody>
        <div className="flex flex-col gap-6">
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Eyebrow as="h3">Capacity now</Eyebrow>
              <span className="text-xs text-muted-foreground tabular-nums">
                {summary.busy} busy · {summary.idle} idle
                {summary.offline + summary.draining + summary.provisioning >
                  0 &&
                  ` · ${summary.offline + summary.draining + summary.provisioning} out of rotation`}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
              <CapacityGrid
                members={members}
                runs={runs}
                paused={paused}
                slots={pool.autoscale?.max}
                onOpenRunner={onOpenRunner}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => onRegister(pool.id)}
              >
                <PlusIcon /> Register runner
              </Button>
            </div>
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              {poolSpec(pool)} · {formatCost(pool.costPerMinute, 3)}/min · owned
              by <GroupChip groupId={pool.ownerGroupId} />
            </p>
          </section>

          <section className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor={`${pool.id}-autoscale`} className="text-sm">
                  Autoscaling
                </Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {selfHosted
                    ? "Self-hosted machines are registered by hand, so this pool runs at a fixed size. Add capacity with Register runner."
                    : enabled
                      ? "Runners are added when the queue builds up and removed after they sit idle."
                      : `Fixed at ${fixedSize} runner${fixedSize === 1 ? "" : "s"}. Turn it on to follow demand instead.`}
                </p>
              </div>
              <Switch
                id={`${pool.id}-autoscale`}
                checked={enabled}
                disabled={selfHosted}
                onCheckedChange={(v) => setEnabled(v)}
              />
            </div>

            {enabled && (
              <div className="grid gap-x-6 gap-y-5 rounded-lg border bg-card p-4 sm:grid-cols-2">
                <Control
                  id={`${pool.id}-min`}
                  label="Minimum runners"
                  value={draft.min}
                  display={String(draft.min)}
                  min={0}
                  max={12}
                  onChange={(v) => set({ min: v })}
                  hint="Kept warm around the clock, even with an empty queue."
                />
                <Control
                  id={`${pool.id}-max`}
                  label="Maximum runners"
                  value={draft.max}
                  display={String(draft.max)}
                  min={1}
                  max={24}
                  onChange={(v) => set({ max: v })}
                  hint={
                    draft.max < members.length
                      ? `${members.length - draft.max} runner${members.length - draft.max === 1 ? "" : "s"} above the ceiling stay until idle.`
                      : "Hard ceiling. Jobs queue once it is reached."
                  }
                  hintTone={draft.max < members.length ? "warning" : undefined}
                />
                <Control
                  id={`${pool.id}-queue`}
                  label="Scale up at queue depth"
                  value={draft.scaleUpQueueDepth}
                  display={`${draft.scaleUpQueueDepth} job${draft.scaleUpQueueDepth === 1 ? "" : "s"}`}
                  min={1}
                  max={10}
                  onChange={(v) => set({ scaleUpQueueDepth: v })}
                  hint="Lower reacts sooner; higher tolerates short bursts."
                />
                <Control
                  id={`${pool.id}-idle`}
                  label="Idle timeout"
                  value={draft.idleTimeoutMin}
                  display={`${draft.idleTimeoutMin} min`}
                  min={1}
                  max={60}
                  onChange={(v) => set({ idleTimeoutMin: v })}
                  hint="How long an idle runner lingers before it is removed."
                />
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <Eyebrow as="h3">
                {dirty ? "Projected with these settings" : "Last 24 hours"}
              </Eyebrow>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                The pool&apos;s last 24 hours of demand replayed against{" "}
                {dirty ? "the settings above" : "the saved settings"}. An
                estimate, not a guarantee.
              </p>
            </div>
            <div className="grid grid-cols-3 divide-x rounded-lg border bg-card">
              <Figure
                label="Average wait"
                value={formatSeconds(projected.avgWaitSec)}
                delta={projected.avgWaitSec - baseline.avgWaitSec}
                format={(d) =>
                  `${d > 0 ? "+" : "-"}${formatSeconds(Math.abs(d))}`
                }
                show={dirty}
              />
              <Figure
                label="p95 wait"
                value={formatSeconds(projected.p95WaitSec)}
                delta={projected.p95WaitSec - baseline.p95WaitSec}
                format={(d) =>
                  `${d > 0 ? "+" : "-"}${formatSeconds(Math.abs(d))}`
                }
                show={dirty}
              />
              <Figure
                label="Cost per day"
                value={formatCost(projected.dailyCost)}
                delta={
                  Math.round((projected.dailyCost - baseline.dailyCost) * 100) /
                  100
                }
                format={(d) => `${d > 0 ? "+" : "-"}${formatCost(Math.abs(d))}`}
                show={dirty}
              />
            </div>
            <DemandChart estimate={projected} ceiling={effective.max} />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {projected.saturatedHours > 0 ? (
                <>
                  <span className="font-medium text-warning-text">
                    {projected.saturatedHours} hour
                    {projected.saturatedHours === 1 ? "" : "s"} over the ceiling
                  </span>
                  , with up to {Math.ceil(projected.peakQueue)} job
                  {Math.ceil(projected.peakQueue) === 1 ? "" : "s"} queued.
                </>
              ) : (
                "Demand stays under the ceiling all day."
              )}{" "}
              Peaks at {projected.peakRunners} runner
              {projected.peakRunners === 1 ? "" : "s"};{" "}
              {projected.runnerHours.toLocaleString()} runner-hours online. Cost
              here counts every hour a runner is online; spend on the board
              counts busy minutes only.
            </p>
          </section>
        </div>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          dirty && (
            <Button variant="ghost" onClick={reset}>
              <RotateCcwIcon /> Reset
            </Button>
          )
        }
        primary={
          !selfHosted && (
            <Button disabled={!dirty} onClick={save}>
              <CheckIcon /> Save scaling
            </Button>
          )
        }
      />
    </>
  )
}

function Control({
  id,
  label,
  value,
  display,
  min,
  max,
  onChange,
  hint,
  hintTone,
}: {
  id: string
  label: string
  value: number
  display: string
  min: number
  max: number
  onChange: (v: number) => void
  hint: string
  hintTone?: "warning"
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label id={id} className="text-xs font-medium text-muted-foreground">
          {label}
        </Label>
        <span className="text-sm font-semibold tabular-nums">{display}</span>
      </div>
      <Slider
        aria-labelledby={id}
        value={[value]}
        min={min}
        max={max}
        step={1}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
      />
      <p
        className={cn(
          "text-xs leading-snug",
          hintTone === "warning" ? "text-warning-text" : "text-muted-foreground"
        )}
      >
        {hint}
      </p>
    </div>
  )
}

function Figure({
  label,
  value,
  delta,
  format,
  show,
}: {
  label: string
  value: string
  delta: number
  format: (delta: number) => string
  show: boolean
}) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      <p
        className={cn(
          "h-4 text-xs tabular-nums",
          delta === 0
            ? "text-muted-foreground"
            : delta < 0
              ? "text-success-text"
              : "text-danger-text"
        )}
      >
        {show ? (delta === 0 ? "No change" : `${format(delta)} vs saved`) : ""}
      </p>
    </div>
  )
}

/**
 * Hourly demand against the capacity the autoscaler would hold: a column per
 * hour (runners needed), the part above capacity in amber (jobs that queue),
 * and a tick for capacity. The dashed line is the ceiling.
 */
function DemandChart({
  estimate,
  ceiling,
}: {
  estimate: ScalingEstimate
  ceiling: number
}) {
  const top = Math.max(
    ceiling,
    ...estimate.hours.map((h) => Math.max(h.demand, h.capacity))
  )
  const scale = Math.max(1, Math.ceil(top * 1.1))
  const pct = (v: number) => `${(v / scale) * 100}%`
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="relative h-28">
        <div
          aria-hidden
          className="absolute inset-x-0 border-t border-dashed border-foreground/35"
          style={{ bottom: pct(ceiling) }}
        >
          <span className="absolute -top-4 right-0 text-3xs text-muted-foreground tabular-nums">
            max {ceiling}
          </span>
        </div>
        <div className="absolute inset-0 flex items-end gap-[3px]">
          {estimate.hours.map((h) => {
            const served = Math.min(h.demand, h.capacity)
            return (
              <Tooltip key={h.label}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`${h.label}: ${h.demand} runners needed, ${h.capacity} online, wait ${formatSeconds(h.waitSec)}`}
                      className="group/col relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    />
                  }
                >
                  {h.queue > 0 && (
                    <span
                      className="mb-px w-full rounded-t-[3px] bg-warning"
                      style={{ height: pct(h.queue) }}
                    />
                  )}
                  <span
                    className={cn(
                      "w-full bg-chart-1 opacity-85 group-hover/col:opacity-100",
                      h.queue > 0 ? "" : "rounded-t-[3px]"
                    )}
                    style={{ height: pct(served), minHeight: 1 }}
                  />
                  <span
                    aria-hidden
                    className="absolute inset-x-0 h-0.5 rounded-full bg-foreground/70"
                    style={{ bottom: pct(h.capacity) }}
                  />
                </TooltipTrigger>
                <TooltipContent className="flex-col items-start gap-0.5">
                  <span className="font-medium">{h.label} UTC</span>
                  <span className="tabular-nums opacity-80">
                    {h.demand} needed · {h.capacity} online
                  </span>
                  <span className="tabular-nums opacity-80">
                    {h.queue > 0 ? `${h.queue} queued · ` : ""}wait{" "}
                    {formatSeconds(h.waitSec)}
                  </span>
                </TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-3xs text-muted-foreground tabular-nums">
        <span>{estimate.hours[0]?.label}</span>
        <span>{estimate.hours[6]?.label}</span>
        <span>{estimate.hours[12]?.label}</span>
        <span>{estimate.hours[18]?.label}</span>
        <span>{estimate.hours[23]?.label}</span>
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-chart-1" /> Runners needed
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-warning" /> Queued
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-foreground/70" /> Runners
          online
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-foreground/50" />{" "}
          Ceiling
        </li>
      </ul>
    </div>
  )
}
