"use client"

import { tierLabel } from "../kit"
import * as React from "react"
import { cn } from "cn"
import {
  CircleOffIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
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
import { NOW } from "@/lib/data/seed"
import {
  gateEvaluations,
  type EnvironmentTier,
  type GateEnforcement,
  type GateEvaluation,
  type PipelineRun,
  type PolicyGate,
} from "@/lib/data/cicd"

import { engineNow, logCicd } from "../engine"
import { gateStore } from "../store"
import {
  enforcementLabel,
  enforcementMeaning,
  enforcementOrder,
  gateTarget,
  isLoosening,
} from "./shared"

export const enforcementIcon: Record<GateEnforcement, LucideIcon> = {
  enforce: ShieldCheckIcon,
  warn: TriangleAlertIcon,
  off: CircleOffIcon,
}

const activeClass: Record<GateEnforcement, string> = {
  enforce: "bg-success/15 text-success-text ring-1 ring-success/35",
  warn: "bg-warning/20 text-warning-text ring-1 ring-warning/45",
  off: "bg-card text-muted-foreground ring-1 ring-border",
}

/**
 * Enforce / warn / off as one segmented radio group. `compact` is the icon
 * only cell used in the matrix; the default shows labels for the sheet.
 */
export function EnforcementControl({
  value,
  onChange,
  label,
  compact = false,
  className,
}: {
  value: GateEnforcement
  onChange: (next: GateEnforcement) => void
  /** Accessible name, e.g. "Signed artifacts only on Production". */
  label: string
  compact?: boolean
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-value={value}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg bg-muted/70 p-0.5",
        className
      )}
    >
      {enforcementOrder.map((option) => {
        const Icon = enforcementIcon[option]
        const active = option === value
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={compact ? enforcementLabel[option] : undefined}
            title={`${enforcementLabel[option]}: ${enforcementMeaning[option]}`}
            onClick={(e) => {
              e.stopPropagation()
              if (!active) onChange(option)
            }}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 motion-reduce:transition-none",
              compact ? "size-6" : "h-7 px-2.5",
              active
                ? activeClass[option]
                : "text-muted-foreground/45 hover:bg-card/70 hover:text-foreground"
            )}
          >
            <Icon className="size-3.5" strokeWidth={active ? 2.25 : 2} />
            {!compact && enforcementLabel[option]}
          </button>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Activity                                                                    */
/* -------------------------------------------------------------------------- */

export interface GateActivity {
  evaluations: GateEvaluation[]
  count30d: number
  passed: number
  warned: number
  blocked: number
  passRatePct: number
  /** Latest evaluation that did not pass. */
  lastTriggered?: GateEvaluation
}

/** A gate's evaluations over live runs, with the 30-day tallies. */
export function gateActivity(
  gate: PolicyGate,
  runs: PipelineRun[]
): GateActivity {
  const evaluations = gateEvaluations(gate, runs)
  const since = new Date(NOW.getTime() - 30 * 86_400_000).toISOString()
  const recent = evaluations.filter((e) => e.at >= since)
  const blocked = recent.filter((e) => e.result === "fail").length
  const warned = recent.filter((e) => e.result === "warn").length
  return {
    evaluations,
    count30d: recent.length,
    passed: recent.length - blocked - warned,
    warned,
    blocked,
    passRatePct: recent.length
      ? Math.round(((recent.length - blocked) / recent.length) * 1000) / 10
      : 100,
    lastTriggered: evaluations.find((e) => e.result !== "pass"),
  }
}

/* -------------------------------------------------------------------------- */
/* Changing enforcement                                                        */
/* -------------------------------------------------------------------------- */

export interface EnforcementChange {
  gate: PolicyGate
  tier: EnvironmentTier
  next: GateEnforcement
  /** Runs the gate blocked in the last 30 days, for the consequence text. */
  blocked30d: number
}

function apply({ gate, tier, next }: EnforcementChange) {
  const previous = gate.enforcement[tier]
  gateStore.patch(gate.id, (g) => ({
    ...g,
    enforcement: { ...g.enforcement, [tier]: next },
    updatedAt: engineNow().toISOString(),
  }))
  logCicd({
    action: "cicd.gate.enforcement-changed",
    target: gateTarget(gate),
    summary: `${gate.name}: ${tierLabel[tier]} ${enforcementLabel[previous].toLowerCase()} to ${enforcementLabel[next].toLowerCase()}`,
    before: `${tierLabel[tier]}: ${previous}`,
    after: `${tierLabel[tier]}: ${next}`,
  })
  const loosened = isLoosening(previous, next)
  const message = `${gate.name}: ${enforcementLabel[next]} on ${tierLabel[tier]}`
  const description = `Was ${enforcementLabel[previous].toLowerCase()}. ${enforcementMeaning[next]}`
  if (loosened) toast.warning(message, { description })
  else toast.success(message, { description })
}

/**
 * Change a gate's enforcement on a tier. Loosening production goes through a
 * confirmation that spells out what stops being blocked; everything else
 * applies at once. Render `dialog` once next to the controls.
 */
export function useEnforcementChange() {
  const [pending, setPending] = React.useState<EnforcementChange | null>(null)

  const request = (change: EnforcementChange) => {
    const previous = change.gate.enforcement[change.tier]
    if (previous === change.next) return
    if (change.tier === "production" && isLoosening(previous, change.next))
      setPending(change)
    else apply(change)
  }

  const previous = pending ? pending.gate.enforcement[pending.tier] : "enforce"
  const dialog = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(o) => !o && setPending(null)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {pending?.next === "off" ? "Turn off" : "Stop enforcing"} this gate
            on production?
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-medium text-foreground">
              {pending?.gate.name}
            </span>{" "}
            goes from {enforcementLabel[previous].toLowerCase()} to{" "}
            {pending ? enforcementLabel[pending.next].toLowerCase() : ""}.{" "}
            {pending?.next === "off"
              ? "It is no longer evaluated for production, so nothing is recorded when a release would have failed it."
              : "A release that fails it is only flagged and still ships to production."}{" "}
            {pending && pending.blocked30d > 0
              ? `In the last 30 days it blocked ${pending.blocked30d} run${pending.blocked30d === 1 ? "" : "s"} that would now go through.`
              : "It has not blocked a run in the last 30 days."}{" "}
            {previous === "enforce" &&
              "The compliance posture score drops, and the change is written to the audit trail."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            Keep {enforcementLabel[previous].toLowerCase()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (pending) apply(pending)
              setPending(null)
            }}
          >
            {pending
              ? `Set to ${enforcementLabel[pending.next].toLowerCase()}`
              : "Confirm"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { request, dialog }
}
