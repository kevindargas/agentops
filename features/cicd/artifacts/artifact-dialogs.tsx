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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import type { Artifact } from "@/lib/data/cicd"
import { formatBytes } from "@/lib/format"

import {
  deleteArtifact,
  quarantineArtifact,
  releaseQuarantine,
} from "./actions"
import { artifactShortName } from "./selectors"

export type ArtifactDialogState = {
  kind: "quarantine" | "release" | "delete"
  artifact: Artifact
} | null

const envCount = (n: number) =>
  `${n} ${n === 1 ? "environment" : "environments"}`

/**
 * Confirmations for the three registry actions with consequences outside this
 * page. One instance serves the row menus and the sheet footer.
 */
export function ArtifactDialogs({
  state,
  onClose,
  onDeleted,
}: {
  state: ArtifactDialogState
  onClose: () => void
  /** Called after a delete so the caller can close the sheet. */
  onDeleted: (id: string) => void
}) {
  const [reason, setReason] = React.useState("")
  // Keep the last artifact while the dialog animates out.
  const [shown, setShown] = React.useState(state)
  if (state && state !== shown) setShown(state)
  const a = (state ?? shown)?.artifact
  const label = a ? `${artifactShortName(a.name)} ${a.version}` : ""
  const running = a?.deployedEnvIds.length ?? 0
  const close = () => {
    setReason("")
    onClose()
  }

  return (
    <>
      <AlertDialog
        open={state?.kind === "quarantine"}
        onOpenChange={(o) => !o && close()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quarantine {label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Every new deployment of this digest is refused: the environments
              pre-flight shows it as blocked and deploy pipelines fail at
              verify.{" "}
              {running > 0
                ? `It keeps running in ${envCount(running)} until those are rolled forward or back.`
                : "It is not running anywhere right now."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field>
            <FieldLabel htmlFor="quarantine-reason">Reason</FieldLabel>
            <Textarea
              id="quarantine-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="What was found and what has to happen before release"
            />
            <FieldDescription>
              Shown wherever the artifact is blocked, and in the audit log.
            </FieldDescription>
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={reason.trim().length < 10}
              onClick={() => {
                if (a && quarantineArtifact(a.id, reason.trim()))
                  toast.success(`${label} quarantined`, {
                    description: "New deployments of this digest are refused.",
                  })
                close()
              }}
            >
              Quarantine
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={state?.kind === "release"}
        onOpenChange={(o) => !o && close()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Release {label} from quarantine?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The digest becomes deployable again. Policy gates still apply, so
              an open critical finding or a missing signature keeps blocking it.
              {a?.quarantineReason && (
                <span className="mt-2 block rounded-md border bg-muted/40 px-2.5 py-2 text-xs">
                  Quarantined because: {a.quarantineReason}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (a && releaseQuarantine(a.id))
                  toast.success(`${label} released from quarantine`, {
                    description: "Environments can deploy this digest again.",
                  })
                close()
              }}
            >
              Release quarantine
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={state?.kind === "delete"}
        onOpenChange={(o) => !o && close()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
            <AlertDialogDescription>
              The digest and its {a?.tags.length ?? 0} tags are removed from the
              registry and {a ? formatBytes(a.sizeBytes) : ""} is reclaimed.
              Nothing can roll back to this version afterwards, and pipelines
              that pin it will fail to pull.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (a && deleteArtifact(a.id)) {
                  toast(`${label} deleted`, {
                    description: `${formatBytes(a.sizeBytes)} reclaimed from the registry.`,
                  })
                  onDeleted(a.id)
                }
                close()
              }}
            >
              Delete artifact
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
