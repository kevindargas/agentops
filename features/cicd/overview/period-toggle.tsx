"use client"

import { useUrlParam } from "../use-url-state"
import * as React from "react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import {
  DEFAULT_OVERVIEW_PERIOD,
  overviewPeriods,
  resolveOverviewPeriod,
} from "./period"

/** Reads `?period=`; must sit inside `<Suspense>`. */
export function useOverviewPeriod() {
  const [raw] = useUrlParam("period")
  // Stable identity per value, so memoised panels skip engine ticks.
  return React.useMemo(() => resolveOverviewPeriod(raw), [raw])
}

/**
 * The page's one period control (7d / 30d / 90d), bound to `?period=` so the
 * view is linkable. Every panel on the overview reads the same param.
 */
export function PeriodToggle({ className }: { className?: string }) {
  const [raw, setPeriod] = useUrlParam("period")
  const period = resolveOverviewPeriod(raw)
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      value={[period.value]}
      onValueChange={(next) => {
        const value = next[0]
        if (!value) return
        setPeriod(value === DEFAULT_OVERVIEW_PERIOD ? null : String(value))
      }}
      aria-label="Reporting period"
      className={className}
    >
      {overviewPeriods.map((p) => (
        <ToggleGroupItem
          key={p.value}
          value={p.value}
          aria-label={p.long}
          title={p.long}
          className="px-3 text-xs tabular-nums"
        >
          {p.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
