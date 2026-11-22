"use client"

import { cn } from "cn"

import { formatDateTime, timeAgo } from "@/lib/format"

import { useEngineNow } from "../engine"
import { formatSeconds } from "./format"

export interface DurationTextProps {
  /** Duration in seconds, e.g. `runActiveSec(run)` or `job.durationSec`. */
  seconds: number | undefined
  /** Shown when `seconds` is undefined (a job that has not started). */
  fallback?: string
  className?: string
}

/**
 * A duration in tabular figures. For a run pass `runActiveSec(run)` (not
 * `run.durationSec`, which includes time parked at approval gates); for a
 * running job pass `job.elapsedSec`, which the engine updates every tick.
 */
export function DurationText({
  seconds,
  fallback = "–",
  className,
}: DurationTextProps) {
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {seconds === undefined ? fallback : formatSeconds(seconds)}
    </span>
  )
}

/**
 * Elapsed time since an ISO timestamp, ticking with the CI/CD engine clock
 * (pipeline time, 12x real time). Only this leaf re-renders on a tick. The
 * value is derived from the engine store during render, so it is hydration
 * safe and does not set state in an effect.
 *
 * Use it where the store has no counter of its own, e.g. "queued for",
 * "waiting for approval since", "locked for".
 */
export function LiveDuration({
  since,
  className,
}: {
  /** ISO start time. */
  since: string
  className?: string
}) {
  const now = useEngineNow()
  const seconds = (now.getTime() - new Date(since).getTime()) / 1000
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {formatSeconds(seconds)}
    </span>
  )
}

/**
 * "3 minutes ago" against the engine clock. In-session timestamps are later
 * than the frozen `NOW`, so plain `timeAgo(iso)` would say "in 3 minutes";
 * always use this (or `timeAgo(iso, useEngineNow())`) inside CI/CD pages.
 */
export function TimeAgo({
  iso,
  className,
}: {
  iso: string
  className?: string
}) {
  const now = useEngineNow()
  return (
    <time
      dateTime={iso}
      title={formatDateTime(iso)}
      className={cn("whitespace-nowrap", className)}
    >
      {timeAgo(iso, now)}
    </time>
  )
}
