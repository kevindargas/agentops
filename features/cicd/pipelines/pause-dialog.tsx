"use client"

import * as React from "react"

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
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { describeTrigger, isRunActive } from "@/lib/data/cicd"
import { pipelineStore, runStore } from "../store"
import { pausePipeline } from "./actions"

/** Confirm pausing a pipeline, with the consequence and a reason. */
export function PausePipelineDialog({
  pipelineId,
  onClose,
}: {
  pipelineId: string | null
  onClose: () => void
}) {
  const pipelines = pipelineStore.use()
  const pipeline = pipelines.find((p) => p.id === pipelineId)
  const runs = runStore.use()
  const [reason, setReason] = React.useState("")
  const active = pipeline
    ? runs.filter((r) => r.pipelineId === pipeline.id && isRunActive(r)).length
    : 0
  const automatic = pipeline?.triggers.filter((t) => t.kind !== "manual") ?? []

  return (
    <AlertDialog
      open={Boolean(pipeline)}
      onOpenChange={(open) => {
        if (open) return
        setReason("")
        onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Pause {pipeline?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {automatic.length > 0
              ? `${automatic
                  .map((t) => describeTrigger(t, pipelines))
                  .join(
                    ", "
                  )} will stop starting runs, and manual runs are refused until it is resumed.`
              : "Manual runs are refused until it is resumed."}{" "}
            {active > 0
              ? `${active} ${active === 1 ? "run" : "runs"} in flight will finish.`
              : "Nothing is in flight."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor="pause-reason">Reason</FieldLabel>
          <Input
            id="pause-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Shown on the pipeline while it is paused"
          />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (pipeline) pausePipeline(pipeline, reason)
              setReason("")
              onClose()
            }}
          >
            Pause pipeline
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
