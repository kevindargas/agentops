import { cn } from "cn"

import type { Tone } from "@/components/shared/status-badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { toneFill } from "./tones"

export interface Segment {
  /** Stable key; defaults to `label`. */
  key?: string
  label: string
  value: number
  /** Status tone: use for states and severities. */
  tone?: Tone
  /**
   * Fill class instead of a tone, for categories that are not statuses:
   * `"bg-chart-1"` ... `"bg-chart-8"`.
   */
  fill?: string
}

export interface SegmentBarProps {
  segments: Segment[]
  /**
   * Denominator when the segments do not fill the bar (e.g. used of capacity).
   * The remainder shows as empty track. Defaults to the sum of the segments.
   */
  total?: number
  /** Legend below the bar: marker, label and value for every segment. */
  legend?: boolean
  /** Bar thickness: `sm` 6px, `md` 8px (default), `lg` 12px. */
  size?: "sm" | "md" | "lg"
  /** Format a value for the tooltip and legend. Defaults to the number. */
  formatValue?: (value: number) => string
  /** Accessible name; a breakdown of the segments is appended. */
  ariaLabel?: string
  className?: string
}

const sizeClass = { sm: "h-1.5", md: "h-2", lg: "h-3" } as const

/**
 * Proportional segmented bar with 2px surface gaps: vulnerability severities,
 * runner states, outcome mix, build minutes by pool. Each segment has a
 * tooltip with its value and share; zero-value segments are left out of the
 * bar but stay in the legend. An all-zero bar renders an empty track.
 */
export function SegmentBar({
  segments,
  total,
  legend = false,
  size = "md",
  formatValue = (v) => String(v),
  ariaLabel,
  className,
}: SegmentBarProps) {
  const sum = segments.reduce((s, x) => s + Math.max(0, x.value), 0)
  const denom = Math.max(total ?? sum, sum)
  const rest = denom - sum
  const shown = segments.filter((s) => s.value > 0)
  const breakdown = segments
    .map((s) => `${s.label} ${formatValue(s.value)}`)
    .join(", ")
  const fillOf = (s: Segment) => s.fill ?? toneFill[s.tone ?? "neutral"]

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div
        role="img"
        aria-label={ariaLabel ? `${ariaLabel}: ${breakdown}` : breakdown}
        className={cn(
          "flex w-full gap-0.5 overflow-hidden rounded-full",
          sizeClass[size],
          !shown.length && "bg-muted"
        )}
      >
        {shown.map((s) => (
          <Tooltip key={s.key ?? s.label}>
            <TooltipTrigger
              render={
                <span
                  className={cn(
                    "h-full min-w-1 transition-[filter] hover:brightness-110",
                    fillOf(s)
                  )}
                  style={{ flexGrow: s.value, flexBasis: 0 }}
                />
              }
            />
            <TooltipContent className="tabular-nums">
              {s.label} · {formatValue(s.value)}
              {denom > 0 ? ` (${Math.round((s.value / denom) * 100)}%)` : ""}
            </TooltipContent>
          </Tooltip>
        ))}
        {rest > 0 && shown.length > 0 && (
          <span
            aria-hidden
            className="h-full bg-muted"
            style={{ flexGrow: rest, flexBasis: 0 }}
          />
        )}
      </div>
      {legend && (
        <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs">
          {segments.map((s) => (
            <li
              key={s.key ?? s.label}
              className={cn(
                "inline-flex items-center gap-1.5",
                s.value <= 0 && "opacity-55"
              )}
            >
              <span
                aria-hidden
                className={cn("size-2 shrink-0 rounded-[3px]", fillOf(s))}
              />
              <span className="text-muted-foreground">{s.label}</span>
              <span className="font-medium tabular-nums">
                {formatValue(s.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
