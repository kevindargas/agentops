"use client"

import * as React from "react"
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
import { getPipeline, type FlakyTest } from "@/lib/data/cicd"

import { markFixed, restoreFixed, setQuarantine } from "./actions"

export type FlakyDialogState = {
  kind: "quarantine" | "unquarantine" | "fix"
  test: FlakyTest
} | null

const copy = {
  quarantine: {
    title: "Quarantine this test?",
    action: "Quarantine",
    body: (pipeline: string) =>
      `It keeps running and its results are still reported here, but a failure no longer fails ${pipeline} or blocks a merge. Regressions in this test will not be caught until it returns to gating.`,
  },
  unquarantine: {
    title: "Return this test to gating?",
    action: "Return to gating",
    body: (pipeline: string) =>
      `A failure fails ${pipeline} again. If the test is still flaky, runs will need a retry roughly once per the flake rate.`,
  },
  fix: {
    title: "Mark this test as fixed?",
    action: "Mark fixed",
    body: (pipeline: string) =>
      `It leaves the flaky list and gates ${pipeline} like any other test. It is listed again if it passes only on a retry.`,
  },
}

/** Confirmations for the flaky-test actions that change what gates a run. */
export function FlakyDialogs({
  state,
  onClose,
  onFixed,
}: {
  state: FlakyDialogState
  onClose: () => void
  /** Called after a test is marked fixed, so the caller can close its sheet. */
  onFixed: (id: string) => void
}) {
  // Keep the last test while the dialog animates out.
  const [shown, setShown] = React.useState(state)
  if (state && state !== shown) setShown(state)
  const current = state ?? shown
  if (!current) return null
  const { kind, test } = current
  const text = copy[kind]
  const pipeline = getPipeline(test.pipelineId)?.name ?? test.pipelineId

  function confirm() {
    if (kind === "quarantine" && setQuarantine(test.id, true))
      toast.success("Test quarantined", {
        description: `${test.name} is skipped in gating and still reported.`,
      })
    if (kind === "unquarantine" && setQuarantine(test.id, false))
      toast.success("Test returned to gating", {
        description: `${test.name} can fail ${pipeline} again.`,
      })
    if (kind === "fix" && markFixed(test.id)) {
      onFixed(test.id)
      toast.success("Marked as fixed", {
        description: `${test.name} left the flaky list.`,
        action: {
          label: "Undo",
          onClick: () => {
            if (restoreFixed(test.id)) toast("Returned to the flaky list")
          },
        },
      })
    }
    onClose()
  }

  return (
    <AlertDialog open={Boolean(state)} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{text.title}</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="mb-2 block font-mono text-xs break-words text-foreground">
              {test.name}
            </span>
            {text.body(pipeline)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirm}>{text.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
