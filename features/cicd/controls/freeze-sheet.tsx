"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { RecordLink } from "@/components/shared/record-link"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import {
  environmentLanes,
  freezeStatus,
  type CicdFreezeWindow,
  type FreezeException,
} from "@/lib/data/cicd"
import { clock } from "@/lib/data/seed"
import { currentUser } from "@/lib/data/users"
import { formatDateTime, formatDuration } from "@/lib/format"

import { engineNow, logCicd, useEngineNow } from "../engine"
import { environmentTierLabel } from "../kit"
import { environmentStore, freezeWindowStore, pipelineStore } from "../store"
import { addDays, freezeTarget, nextId, slug } from "./shared"

const toInput = (iso: string) => iso.slice(0, 16)
const fromInput = (v: string) => {
  const d = new Date(`${v}:00.000Z`)
  return Number.isNaN(d.getTime()) ? "" : d.toISOString()
}

const NONE = "none"

/**
 * Create or edit a freeze window. `window` is the record to edit, `"new"`
 * opens a blank form, `null` closes the sheet (`?freeze=`).
 */
export function FreezeSheet({
  window: win,
  onOpenChange,
  onEnd,
}: {
  window: CicdFreezeWindow | "new" | null
  onOpenChange: (open: boolean) => void
  onEnd: (id: string) => void
}) {
  return (
    <Sheet open={win !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {win && (
          <FreezeForm
            key={win === "new" ? "new" : win.id}
            window={win === "new" ? null : win}
            onClose={() => onOpenChange(false)}
            onEnd={onEnd}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function FreezeForm({
  window: win,
  onClose,
  onEnd,
}: {
  window: CicdFreezeWindow | null
  onClose: () => void
  onEnd: (id: string) => void
}) {
  const environments = environmentStore.use()
  const pipelines = pipelineStore.use()
  const now = useEngineNow()
  const create = win === null
  const formId = React.useId()
  const status = win ? freezeStatus(win, now) : "Upcoming"
  const readOnly = status === "Ended"

  const [name, setName] = React.useState(win?.name ?? "")
  const [start, setStart] = React.useState(() =>
    toInput(win?.start ?? addDays(engineNow(), 1))
  )
  const [end, setEnd] = React.useState(() =>
    toInput(win?.end ?? addDays(engineNow(), 3))
  )
  const [envIds, setEnvIds] = React.useState<string[]>(win?.envIds ?? [])
  const [reason, setReason] = React.useState(win?.reason ?? "")
  const [exceptions, setExceptions] = React.useState<FreezeException[]>(
    win?.exceptions ?? []
  )
  const [confirmDelete, setConfirmDelete] = React.useState(false)

  const [xChange, setXChange] = React.useState("")
  const [xPipeline, setXPipeline] = React.useState(NONE)
  const [xReason, setXReason] = React.useState("")

  const startIso = fromInput(start)
  const endIso = fromInput(end)
  const ordered = Boolean(startIso && endIso && endIso > startIso)
  const hours = ordered
    ? Math.round(
        (new Date(endIso).getTime() - new Date(startIso).getTime()) / 3_600_000
      )
    : 0
  const valid =
    name.trim().length >= 3 &&
    ordered &&
    envIds.length > 0 &&
    reason.trim().length >= 10
  const lanes = environmentLanes(environments)
  const productionIds = environments
    .filter((e) => e.tier === "production")
    .map((e) => e.id)
  const allProduction =
    productionIds.length > 0 && productionIds.every((id) => envIds.includes(id))

  const pipelineItems = [
    { value: NONE, label: "Any pipeline" },
    ...pipelines
      .filter((p) => p.kind === "CD" || p.kind === "Release")
      .map((p) => ({ value: p.id, label: p.name })),
  ]
  const changeOk = /^CHG\d{7}$/.test(xChange.trim())
  const canAddException =
    (changeOk || (xChange.trim() === "" && xPipeline !== NONE)) &&
    xReason.trim().length >= 5

  const addException = () => {
    if (!canAddException) return
    setExceptions((list) => [
      ...list,
      {
        id: nextId("fex-", [
          ...freezeWindowStore
            .get()
            .flatMap((w) => w.exceptions.map((x) => x.id)),
          ...list.map((x) => x.id),
        ]),
        changeNumber: changeOk ? xChange.trim() : undefined,
        pipelineId: xPipeline === NONE ? undefined : xPipeline,
        reason: xReason.trim(),
        approvedById: currentUser.id,
      },
    ])
    setXChange("")
    setXPipeline(NONE)
    setXReason("")
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid || readOnly) return
    const envNames = envIds
      .map((id) => environments.find((x) => x.id === id)?.name ?? id)
      .join(", ")
    if (create) {
      const base = `frz-${slug(name)}`
      const id = freezeWindowStore.get().some((w) => w.id === base)
        ? `${base}-${freezeWindowStore.get().length + 1}`
        : base
      const next: CicdFreezeWindow = {
        id,
        name: name.trim(),
        start: startIso,
        end: endIso,
        envIds,
        reason: reason.trim(),
        createdById: currentUser.id,
        exceptions,
      }
      freezeWindowStore.add(next, "end")
      logCicd({
        action: "cicd.freeze.created",
        target: freezeTarget(next),
        summary: `Scheduled freeze ${next.name} on ${envNames}`,
        after: `${formatDateTime(startIso)} to ${formatDateTime(endIso)}`,
        reason: next.reason,
      })
      const startsNow = freezeStatus(next, engineNow()) === "Active"
      toast.success(`${next.name} ${startsNow ? "is active" : "scheduled"}`, {
        description: `${startsNow ? "Deployments are held on" : "Will hold deployments on"} ${envNames} for ${formatDuration(hours)}.`,
      })
    } else {
      freezeWindowStore.patch(win.id, {
        name: name.trim(),
        start: startIso,
        end: endIso,
        envIds,
        reason: reason.trim(),
        exceptions,
      })
      logCicd({
        action: "cicd.freeze.updated",
        target: freezeTarget({ id: win.id, name: name.trim() }),
        summary: `Updated freeze ${name.trim()}`,
        before: `${formatDateTime(win.start)} to ${formatDateTime(win.end)}, ${win.envIds.length} environments, ${win.exceptions.length} exceptions`,
        after: `${formatDateTime(startIso)} to ${formatDateTime(endIso)}, ${envIds.length} environments, ${exceptions.length} exceptions`,
      })
      toast.success(`${name.trim()} saved`, {
        description: `${envNames} · ${formatDuration(hours)} · ${exceptions.length} exception${exceptions.length === 1 ? "" : "s"}.`,
      })
    }
    onClose()
  }

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        {create ? (
          <>
            <SheetTitle className="text-lg leading-tight">
              New freeze window
            </SheetTitle>
            <SheetDescription>
              While a window is active, deployments to its environments are
              refused and deploy jobs wait in the queue. Rollbacks are always
              allowed.
            </SheetDescription>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 pr-8">
              <StateBadge state={status} pulse={status === "Active"} />
              <span className="ml-auto">
                <UserChip userId={win.createdById} size="xs" />
              </span>
            </div>
            <SheetTitle className="text-lg leading-tight">
              {win.name}
            </SheetTitle>
            <SheetDescription>
              {readOnly
                ? "This window has ended. It is kept for the record and can no longer be edited."
                : win.reason}
            </SheetDescription>
          </>
        )}
      </SheetHeader>

      <SheetBody>
        <form id={formId} onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
              <Input
                id={`${formId}-name`}
                value={name}
                disabled={readOnly}
                onChange={(e) => setName(e.target.value)}
                placeholder="Quarter-close payments freeze"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`${formId}-start`}>
                  Starts (UTC)
                </FieldLabel>
                <Input
                  id={`${formId}-start`}
                  type="datetime-local"
                  value={start}
                  disabled={readOnly}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${formId}-end`}>Ends (UTC)</FieldLabel>
                <Input
                  id={`${formId}-end`}
                  type="datetime-local"
                  value={end}
                  disabled={readOnly}
                  aria-invalid={!ordered || undefined}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </Field>
            </div>
            <FieldDescription className="-mt-3">
              {ordered
                ? `Holds deployments for ${formatDuration(hours)}.`
                : "The end must be after the start."}
            </FieldDescription>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel>Environments</FieldLabel>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setEnvIds((ids) =>
                        allProduction
                          ? ids.filter((id) => !productionIds.includes(id))
                          : [...new Set([...ids, ...productionIds])]
                      )
                    }
                  >
                    {allProduction ? "Clear production" : "All production"}
                  </Button>
                )}
              </div>
              <div className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
                {lanes.map((lane) => (
                  <div key={lane.lane} className="space-y-2">
                    <p className="eyebrow">{lane.lane}</p>
                    {lane.environments.map((env) => {
                      const id = `${formId}-${env.id}`
                      return (
                        <div key={env.id} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={envIds.includes(env.id)}
                            disabled={readOnly}
                            onCheckedChange={(v) =>
                              setEnvIds((ids) =>
                                v === true
                                  ? [...ids, env.id]
                                  : ids.filter((x) => x !== env.id)
                              )
                            }
                          />
                          <Label htmlFor={id} className="text-sm font-normal">
                            {env.name.split(" · ")[1] ?? env.name}
                            <span className="text-xs text-muted-foreground">
                              {environmentTierLabel(env.tier)}
                            </span>
                          </Label>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
              {envIds.length === 0 && (
                <FieldDescription>
                  Pick at least one environment.
                </FieldDescription>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor={`${formId}-reason`}>Reason</FieldLabel>
              <Textarea
                id={`${formId}-reason`}
                value={reason}
                disabled={readOnly}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="Shown to anyone whose deployment is refused."
              />
            </Field>

            <Field>
              <FieldLabel>Exceptions</FieldLabel>
              <FieldDescription>
                A change ticket or pipeline that may deploy during the window.
              </FieldDescription>
              {exceptions.length > 0 && (
                <ul className="divide-y rounded-lg border">
                  {exceptions.map((x) => (
                    <li key={x.id} className="flex items-start gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="flex flex-wrap items-center gap-x-2 text-sm">
                          {x.changeNumber && (
                            <RecordLink number={x.changeNumber} auto />
                          )}
                          {x.pipelineId && (
                            <span className="truncate text-xs text-muted-foreground">
                              {pipelines.find((p) => p.id === x.pipelineId)
                                ?.name ?? x.pipelineId}
                            </span>
                          )}
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {x.reason}
                        </p>
                      </div>
                      <UserChip userId={x.approvedById} size="xs" hideName />
                      {!readOnly && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove exception ${x.changeNumber ?? x.pipelineId ?? x.id}`}
                          onClick={() =>
                            setExceptions((list) =>
                              list.filter((e) => e.id !== x.id)
                            )
                          }
                        >
                          <XIcon />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!readOnly && (
                <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <Input
                    value={xChange}
                    onChange={(e) => setXChange(e.target.value.toUpperCase())}
                    placeholder="CHG0031120"
                    aria-label="Change number"
                    aria-invalid={(xChange !== "" && !changeOk) || undefined}
                    className="font-mono"
                  />
                  <Select
                    items={pipelineItems}
                    value={xPipeline}
                    onValueChange={(v) => v && setXPipeline(String(v))}
                  >
                    <SelectTrigger aria-label="Pipeline" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {pipelineItems.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={xReason}
                    onChange={(e) => setXReason(e.target.value)}
                    placeholder="Why this may ship during the freeze"
                    aria-label="Exception reason"
                    className="sm:col-span-2"
                  />
                  <div className="flex items-center justify-between gap-2 sm:col-span-2">
                    <p className="text-xs text-muted-foreground">
                      A change number (CHG + 7 digits) or a pipeline, plus a
                      reason.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={!canAddException}
                      onClick={addException}
                    >
                      <PlusIcon /> Add exception
                    </Button>
                  </div>
                </div>
              )}
            </Field>
          </FieldGroup>
        </form>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          !create &&
          (status === "Active" ? (
            <Button variant="ghost" onClick={() => onEnd(win.id)}>
              End now
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2Icon /> Delete
            </Button>
          ))
        }
        primary={
          !readOnly && (
            <Button type="submit" form={formId} disabled={!valid}>
              <CheckIcon /> {create ? "Schedule freeze" : "Save window"}
            </Button>
          )
        }
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {win?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {status === "Upcoming"
                ? "The window is removed from the calendar, so deployments to its environments will not be held when it was due to start."
                : "The ended window is removed from the calendar. The audit trail keeps the record that it existed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!win) return
                freezeWindowStore.remove(win.id)
                logCicd({
                  action: "cicd.freeze.deleted",
                  target: {
                    ...freezeTarget(win),
                    href: "/cicd/controls?tab=freezes",
                  },
                  summary: `Deleted freeze ${win.name}`,
                  before: status,
                })
                toast.success(`${win.name} deleted`)
                setConfirmDelete(false)
                onClose()
              }}
            >
              <Trash2Icon /> Delete window
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** End an active window early; deployments resume at once. */
export function EndFreezeDialog({
  window: win,
  onOpenChange,
}: {
  window: CicdFreezeWindow | null
  onOpenChange: (open: boolean) => void
}) {
  const environments = environmentStore.use()
  const names = (win?.envIds ?? [])
    .map((id) => environments.find((e) => e.id === id)?.name ?? id)
    .join(", ")
  return (
    <AlertDialog open={win !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>End {win?.name} now?</AlertDialogTitle>
          <AlertDialogDescription>
            Deployments to {names} are allowed again immediately, and deploy
            jobs the freeze was holding in the queue start on their own. It was
            due to end {win ? formatDateTime(win.end) : ""}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep the freeze</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (!win) return
              // The frozen demo clock is never later than the engine clock,
              // so an end at `clock()` reads as ended to both.
              freezeWindowStore.patch(win.id, { end: clock().toISOString() })
              logCicd({
                action: "cicd.freeze.ended",
                target: freezeTarget(win),
                summary: `Ended freeze ${win.name} early`,
                before: `Ends ${formatDateTime(win.end)}`,
                after: "Ended",
              })
              toast.success(`${win.name} ended`, {
                description: `${names} can be deployed to again.`,
              })
              onOpenChange(false)
            }}
          >
            End freeze
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
