import { CICD_HISTORY_DAYS } from "@/lib/data/cicd"

/**
 * Reporting period of the CI/CD overview, bound to `?period=`. DORA keys have
 * 90 days of history; pipeline runs and deployments are retained for
 * `CICD_HISTORY_DAYS`, so run-derived panels clamp to that and say so.
 */
export const overviewPeriods = [
  { value: "7d", label: "7d", long: "Last 7 days", days: 7 },
  { value: "30d", label: "30d", long: "Last 30 days", days: 30 },
  { value: "90d", label: "90d", long: "Last 90 days", days: 90 },
] as const

export type OverviewPeriodValue = (typeof overviewPeriods)[number]["value"]

export interface OverviewPeriod {
  value: OverviewPeriodValue
  label: string
  long: string
  /** Days the DORA keys cover. */
  days: number
  /** Days the run- and deployment-derived panels cover. */
  runDays: number
  /** True when `runDays` is shorter than `days`. */
  clamped: boolean
  /** True when the retained history also holds the window before this one. */
  hasPreviousRuns: boolean
}

export const DEFAULT_OVERVIEW_PERIOD: OverviewPeriodValue = "30d"

export function resolveOverviewPeriod(raw: string | null): OverviewPeriod {
  const option =
    overviewPeriods.find((p) => p.value === raw) ??
    overviewPeriods.find((p) => p.value === DEFAULT_OVERVIEW_PERIOD)!
  const runDays = Math.min(option.days, CICD_HISTORY_DAYS)
  return {
    ...option,
    runDays,
    clamped: runDays < option.days,
    hasPreviousRuns: option.days * 2 <= CICD_HISTORY_DAYS,
  }
}

/** "last 7 days", for card descriptions. */
export function runWindowLabel(period: OverviewPeriod) {
  return `last ${period.runDays} days`
}
