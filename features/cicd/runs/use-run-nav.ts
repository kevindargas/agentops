"use client"

import { setUrlParams, useUrlSearch } from "../use-url-state"
import * as React from "react"

export const runTabIds = [
  "summary",
  "logs",
  "tests",
  "artifacts",
  "deployment",
  "changes",
  "config",
] as const

export type RunTabId = (typeof runTabIds)[number]

/**
 * URL state of the run record: `?tab=` for the lower tabs, `?job=` for the
 * selected job and `?line=` for a highlighted log line. The URL is the single
 * source of truth, so every view of the record is linkable and the graph, the
 * timeline, the failure card and the log all drive the same selection.
 */
export function useRunNav() {
  const params = useUrlSearch()
  const tabParam = params.get("tab")
  const job = params.get("job")
  const lineParam = Number(params.get("line"))
  const line =
    Number.isInteger(lineParam) && lineParam > 0 ? lineParam : undefined
  const tab: RunTabId = (runTabIds as readonly string[]).includes(
    tabParam ?? ""
  )
    ? (tabParam as RunTabId)
    : job
      ? "logs"
      : "summary"

  const setTab = React.useCallback((next: RunTabId) => {
    // Summary is the default only while no job is selected, so going back to
    // it clears the job and line along with the tab.
    setUrlParams(
      next === "summary" ? { tab: null, job: null, line: null } : { tab: next }
    )
  }, [])

  /** Open a job's log, optionally at a line. */
  const openJob = React.useCallback((jobId: string, atLine?: number) => {
    setUrlParams({
      tab: "logs",
      job: jobId,
      line: atLine ? String(atLine) : null,
    })
  }, [])

  const setLine = React.useCallback((next: number | undefined) => {
    setUrlParams({ line: next ? String(next) : null })
  }, [])

  return { tab, job, line, setTab, openJob, setLine }
}

export type RunNav = ReturnType<typeof useRunNav>
