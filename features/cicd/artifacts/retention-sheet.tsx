"use client"

import * as React from "react"
import { cn } from "cn"
import { RotateCcwIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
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
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import type { Artifact, ArtifactType } from "@/lib/data/cicd"
import { formatBytes } from "@/lib/format"
import { MonoTag, SegmentBar } from "@/features/cicd/kit"

import {
  retentionStore,
  runRetentionCleanup,
  saveRetentionPolicy,
} from "./actions"
import {
  artifactAgeDays,
  artifactShortName,
  artifactTypes,
  defaultRetentionPolicy,
  retentionPreview,
  type RetentionPolicy,
} from "./selectors"
import { ArtifactTypeIcon } from "./shared"

const typeFill: Record<ArtifactType, string> = {
  "Container image": "bg-chart-1",
  "Model bundle": "bg-chart-2",
  "Helm chart": "bg-chart-3",
  "npm package": "bg-chart-4",
  "Python wheel": "bg-chart-5",
}

const same = (a: RetentionPolicy, b: RetentionPolicy) =>
  artifactTypes.every(
    (t) =>
      a[t].keepLast === b[t].keepLast && a[t].maxAgeDays === b[t].maxAgeDays
  )

const clamp = (raw: string, min: number, max: number) => {
  const n = Math.round(Number(raw))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}

/**
 * Retention policy editor, opened with `?panel=retention`. The preview is
 * computed from the draft against the live registry, so the numbers move as
 * the rules are typed; nothing is removed until the cleanup is confirmed.
 */
export function RetentionSheet({
  open,
  onClose,
  artifacts,
}: {
  open: boolean
  onClose: () => void
  artifacts: Artifact[]
}) {
  const { policy } = retentionStore.use()
  const [draft, setDraft] = React.useState(policy)
  const [confirm, setConfirm] = React.useState(false)
  const dirty = !same(draft, policy)
  const preview = retentionPreview(artifacts, draft)
  const saved = retentionPreview(artifacts, policy)
  const delta = preview.candidates.length - saved.candidates.length
  const total = artifacts.reduce((s, a) => s + a.sizeBytes, 0)

  const update = (
    type: ArtifactType,
    key: "keepLast" | "maxAgeDays",
    raw: string
  ) =>
    setDraft((d) => ({
      ...d,
      [type]: {
        ...d[type],
        [key]: key === "keepLast" ? clamp(raw, 1, 50) : clamp(raw, 1, 365),
      },
    }))

  function save() {
    saveRetentionPolicy(draft)
    toast.success("Retention policy saved", {
      description: `${preview.candidates.length} artifacts (${formatBytes(preview.reclaimBytes)}) are now marked for cleanup.`,
    })
  }

  function cleanup() {
    if (dirty) saveRetentionPolicy(draft)
    const result = runRetentionCleanup()
    setConfirm(false)
    toast.success(`Cleanup removed ${result.removed} artifacts`, {
      description: `${formatBytes(result.reclaimBytes)} reclaimed from the registry${dirty ? "; the edited policy was saved first" : ""}.`,
    })
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle className="pr-8">Retention policy</SheetTitle>
          <SheetDescription>
            A version is removed only when it is outside the newest N of its
            image or package and older than the age limit. Deployed, pinned
            (stable, latest, lts) and quarantined versions are always kept.
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-6">
          <section className="flex flex-col gap-3">
            <Eyebrow as="h3">Rules per type</Eyebrow>
            <div className="overflow-hidden rounded-lg border">
              <div className="hidden grid-cols-[minmax(0,1fr)_7.5rem_7.5rem_5rem] gap-3 border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>Type</span>
                <span>Keep newest</span>
                <span>Older than</span>
                <span className="text-right">Removes</span>
              </div>
              <ul className="divide-y">
                {artifactTypes.map((type) => {
                  const row = preview.byType.find((t) => t.type === type)!
                  const id = type.replace(/\s+/g, "-").toLowerCase()
                  return (
                    <li
                      key={type}
                      className="grid grid-cols-2 items-center gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem_5rem]"
                    >
                      <div className="col-span-2 flex min-w-0 items-center gap-2.5 sm:col-span-1">
                        <ArtifactTypeIcon type={type} size="sm" />
                        <div className="min-w-0 leading-tight">
                          <p className="truncate text-sm font-medium">{type}</p>
                          <p className="text-2xs text-muted-foreground tabular-nums">
                            {row.kept + row.count} in the registry
                          </p>
                        </div>
                        <span className="ml-auto text-xs text-muted-foreground tabular-nums sm:hidden">
                          removes {row.count}
                        </span>
                      </div>
                      <label
                        htmlFor={`${id}-keep`}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground"
                      >
                        <span className="sm:sr-only">Keep newest</span>
                        <Input
                          id={`${id}-keep`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={50}
                          value={draft[type].keepLast}
                          onChange={(e) =>
                            update(type, "keepLast", e.target.value)
                          }
                          className="h-8 w-16 text-right tabular-nums"
                        />
                        <span className="hidden sm:inline">versions</span>
                      </label>
                      <label
                        htmlFor={`${id}-age`}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground"
                      >
                        <span className="sm:sr-only">Older than</span>
                        <Input
                          id={`${id}-age`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={365}
                          value={draft[type].maxAgeDays}
                          onChange={(e) =>
                            update(type, "maxAgeDays", e.target.value)
                          }
                          className="h-8 w-16 text-right tabular-nums"
                        />
                        days
                      </label>
                      <span
                        className={cn(
                          "hidden text-right text-sm font-medium tabular-nums sm:block",
                          row.count === 0 && "text-muted-foreground"
                        )}
                      >
                        {row.count}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          <section
            aria-live="polite"
            className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4"
          >
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <Eyebrow as="h3">Cleanup preview</Eyebrow>
                <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                  {formatBytes(preview.reclaimBytes)}
                  <span className="ml-1.5 text-sm font-medium text-muted-foreground">
                    reclaimable
                  </span>
                </p>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {preview.candidates.length} of {artifacts.length} artifacts
                {dirty && delta !== 0 && (
                  <span className="text-foreground">
                    {" "}
                    ({delta > 0 ? "+" : ""}
                    {delta} vs saved policy)
                  </span>
                )}
                {preview.protectedCount > 0 &&
                  ` · ${preview.protectedCount} eligible but protected`}
              </p>
            </div>
            <SegmentBar
              size="lg"
              legend
              total={total}
              formatValue={formatBytes}
              ariaLabel="Reclaimable storage by type, of total registry storage"
              segments={preview.byType.map((t) => ({
                label: t.type,
                value: t.bytes,
                fill: typeFill[t.type],
              }))}
            />
            {preview.candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing matches these rules. Lower the newest-versions count or
                the age limit to free storage.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Would be removed, oldest first
                </p>
                <ul className="flex flex-col divide-y rounded-md border bg-card">
                  {[...preview.candidates]
                    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
                    .slice(0, 6)
                    .map((a) => (
                      <li
                        key={a.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 text-xs"
                      >
                        <span className="min-w-0 truncate font-medium">
                          {artifactShortName(a.name)}
                        </span>
                        <MonoTag value={a.version} />
                        <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
                          {artifactAgeDays(a)}d · {formatBytes(a.sizeBytes)}
                        </span>
                      </li>
                    ))}
                </ul>
                {preview.candidates.length > 6 && (
                  <p className="text-xs text-muted-foreground">
                    and {preview.candidates.length - 6} more
                  </p>
                )}
              </div>
            )}
          </section>
        </SheetBody>
        <SheetFooterActions
          tertiary={
            <Button
              variant="ghost"
              disabled={same(draft, defaultRetentionPolicy)}
              onClick={() => setDraft(defaultRetentionPolicy)}
            >
              <RotateCcwIcon />
              <span className="hidden sm:inline">Defaults</span>
              <span className="sr-only sm:hidden">Reset to defaults</span>
            </Button>
          }
          cancelLabel="Close"
          secondary={
            <Button variant="outline" disabled={!dirty} onClick={save}>
              Save policy
            </Button>
          }
          primary={
            <Button
              variant="destructive"
              disabled={preview.candidates.length === 0}
              onClick={() => setConfirm(true)}
            >
              <Trash2Icon /> Clean up now
            </Button>
          }
        />
      </SheetContent>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {preview.candidates.length} artifacts?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {formatBytes(preview.reclaimBytes)} is reclaimed and these
              versions can no longer be pulled or rolled back to.
              {dirty && " The edited policy is saved first."} Deployed, pinned
              and quarantined versions are not touched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={cleanup}>
              Remove {preview.candidates.length} artifacts
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  )
}
