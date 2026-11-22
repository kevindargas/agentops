"use client"

import * as React from "react"
import { cn } from "cn"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { TestOutcome } from "@/lib/data/cicd"

const outcomeLabel: Record<TestOutcome, string> = {
  pass: "Passed",
  fail: "Failed",
  flaky: "Flaky (passed on retry)",
  skip: "Skipped",
}

/**
 * Passes are deliberately quiet so failures and flakes carry the strip. Shape
 * differs too: a skip is a short stub, a flake is a notched cell.
 */
const cellClass: Record<TestOutcome, string> = {
  pass: "h-full bg-success/40 dark:bg-success/45",
  fail: "h-full bg-destructive",
  flaky: "h-full bg-warning [clip-path:polygon(0_0,100%_22%,100%_100%,0_100%)]",
  skip: "h-[3px] bg-muted-foreground/35",
}

export interface OutcomeStripProps {
  /** One outcome per run, OLDEST first (as in `FlakyTest.outcomes`). */
  outcomes: TestOutcome[]
  /**
   * Optional label per cell for the tooltip (a date, a run number). Without
   * it the tooltip says "Run 12 of 30".
   */
  labels?: string[]
  /** `sm`: 4x12px cells for table rows. `md`: 6x16px for sheets and cards. */
  size?: "sm" | "md"
  className?: string
}

/**
 * Fixed-cell history of a test: one cell per run, oldest on the left. Failures
 * are solid red, flakes amber with a notch, passes a quiet green, skips a short
 * grey stub. One tooltip follows the pointer and names the hovered cell; on
 * keyboard focus it shows the totals, which are also the accessible name.
 */
export function OutcomeStrip({
  outcomes,
  labels,
  size = "sm",
  className,
}: OutcomeStripProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)
  const counts = { pass: 0, fail: 0, flaky: 0, skip: 0 }
  for (const o of outcomes) counts[o]++
  const summary = `${outcomes.length} runs: ${counts.pass} passed, ${counts.fail} failed, ${counts.flaky} flaky, ${counts.skip} skipped`
  const outcome = hovered !== null ? outcomes[hovered] : undefined

  return (
    <Tooltip trackCursorAxis="x">
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={summary}
            onMouseLeave={() => setHovered(null)}
            className={cn(
              "inline-flex shrink-0 cursor-default items-center gap-px rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              size === "sm" ? "h-3" : "h-4",
              className
            )}
          />
        }
      >
        {outcomes.map((o, i) => (
          <span
            key={i}
            data-outcome={o}
            onMouseEnter={() => setHovered(i)}
            className={cn(
              "flex h-full items-center",
              size === "sm" ? "w-1" : "w-1.5"
            )}
          >
            <span
              className={cn(
                "block w-full rounded-[1.5px] transition-opacity",
                cellClass[o],
                hovered !== null && hovered !== i && "opacity-55"
              )}
            />
          </span>
        ))}
      </TooltipTrigger>
      <TooltipContent className="tabular-nums">
        {outcome
          ? `${labels?.[hovered!] ?? `Run ${hovered! + 1} of ${outcomes.length}`} · ${outcomeLabel[outcome]}`
          : summary}
      </TooltipContent>
    </Tooltip>
  )
}
