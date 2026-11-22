"use client"

import { tierLabel } from "../kit"
import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { HistoryIcon, PlusIcon, ShieldOffIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { RecordLink } from "@/components/shared/record-link"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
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
import { auditHref } from "@/features/agentops/audit/audit-store"
import type { GateExemption, PolicyGate } from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"
import { formatDate, formatUntil } from "@/lib/format"

import { engineNow, logCicd, useEngineNow } from "../engine"
import { JobKindIcon, SegmentBar, TimeAgo, jobKindLabel } from "../kit"
import { gateStore, pipelineStore, repoStore, runStore } from "../store"
import {
  EnforcementControl,
  gateActivity,
  useEnforcementChange,
} from "./enforcement-control"
import { addDays, gateTarget, nextId, tierOrder } from "./shared"

const resultLabel = { pass: "Passed", warn: "Warned", fail: "Blocked" } as const
const expiryItems = [
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
]

/** Gate detail, opened through `?gate=`. */
export function GateSheet({
  gate,
  onOpenChange,
}: {
  gate: PolicyGate | null
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={gate !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {gate && <GateSheetBody key={gate.id} gate={gate} />}
      </SheetContent>
    </Sheet>
  )
}

function targetName(id: string) {
  if (id.startsWith("repo-"))
    return repoStore.get().find((r) => r.id === id)?.fullName ?? id
  return pipelineStore.get().find((p) => p.id === id)?.name ?? id
}

function GateSheetBody({ gate }: { gate: PolicyGate }) {
  const runs = runStore.use()
  const repos = repoStore.use()
  const pipelines = pipelineStore.use()
  const now = useEngineNow()
  const activity = gateActivity(gate, runs)
  const { request, dialog } = useEnforcementChange()
  const [adding, setAdding] = React.useState(false)
  const recent = activity.evaluations.slice(0, 10)

  const revoke = (x: GateExemption) => {
    gateStore.patch(gate.id, (g) => ({
      ...g,
      exemptions: g.exemptions.filter((e) => e.id !== x.id),
      updatedAt: engineNow().toISOString(),
    }))
    logCicd({
      action: "cicd.gate.exemption-revoked",
      target: gateTarget(gate),
      summary: `Revoked the ${targetName(x.targetId)} exemption from ${gate.name}`,
      before: targetName(x.targetId),
    })
    toast.success("Exemption revoked", {
      description: `${targetName(x.targetId)} is held to ${gate.name} again.`,
    })
  }

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <Badge variant="outline" className="text-muted-foreground">
            {gate.category}
          </Badge>
          {gate.evaluatedIn.map((k) => (
            <span
              key={k}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground"
            >
              <JobKindIcon kind={k} className="size-3" />
              {jobKindLabel(k)} jobs
            </span>
          ))}
          <span className="ml-auto">
            <UserChip userId={gate.ownerId} size="xs" />
          </span>
        </div>
        <SheetTitle className="text-lg leading-tight">{gate.name}</SheetTitle>
        <SheetDescription>{gate.description}</SheetDescription>
      </SheetHeader>

      <SheetBody>
        <div className="flex flex-col gap-6">
          <section className="space-y-2">
            <Eyebrow as="h3">Rule</Eyebrow>
            <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed">
              <code>{gate.rule}</code>
            </pre>
          </section>

          <section className="space-y-2">
            <Eyebrow as="h3">Enforcement</Eyebrow>
            <ul className="divide-y rounded-lg border">
              {tierOrder.map((tier) => (
                <li
                  key={tier}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <span className="text-sm">{tierLabel[tier]}</span>
                  <EnforcementControl
                    value={gate.enforcement[tier]}
                    label={`${gate.name} on ${tierLabel[tier]}`}
                    onChange={(next) =>
                      request({
                        gate,
                        tier,
                        next,
                        blocked30d: activity.blocked,
                      })
                    }
                  />
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Last changed <TimeAgo iso={gate.updatedAt} />.
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Eyebrow as="h3">Last 30 days</Eyebrow>
              <span className="text-xs text-muted-foreground tabular-nums">
                {activity.count30d} evaluation
                {activity.count30d === 1 ? "" : "s"} · {activity.passRatePct}%
                not blocked
              </span>
            </div>
            <SegmentBar
              legend
              size="lg"
              ariaLabel="Evaluation results"
              segments={[
                { label: "Passed", value: activity.passed, tone: "success" },
                { label: "Warned", value: activity.warned, tone: "warning" },
                { label: "Blocked", value: activity.blocked, tone: "danger" },
              ]}
            />
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Eyebrow as="h3">Recent evaluations</Eyebrow>
              {activity.blocked > 0 && (
                <Link
                  href={`/cicd/runs?gate=${gate.id}`}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  All blocked runs
                </Link>
              )}
            </div>
            {recent.length === 0 ? (
              <EmptyState
                size="sm"
                title="Not evaluated yet"
                description="No run has reached a job that evaluates this gate."
              />
            ) : (
              <ul className="divide-y rounded-lg border">
                {recent.map((e) => (
                  <li
                    key={e.runId}
                    className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2"
                  >
                    <StateBadge
                      state={resultLabel[e.result]}
                      tone={
                        e.result === "pass"
                          ? "success"
                          : e.result === "warn"
                            ? "warning"
                            : "danger"
                      }
                      size="sm"
                      className="justify-self-start"
                    />
                    <span className="min-w-0">
                      <RecordLink number={e.runId} auto />
                      <span className="block truncate text-xs text-muted-foreground">
                        {e.detail}
                      </span>
                    </span>
                    <TimeAgo
                      iso={e.at}
                      className="text-xs text-muted-foreground"
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Eyebrow as="h3">Exemptions</Eyebrow>
              {!adding && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setAdding(true)}
                >
                  <PlusIcon /> Add exemption
                </Button>
              )}
            </div>
            {gate.exemptions.length === 0 && !adding && (
              <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                No exemptions. Every repository and pipeline is held to this
                gate.
              </p>
            )}
            {gate.exemptions.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {gate.exemptions.map((x) => {
                  const expired = x.expiresAt <= now.toISOString()
                  return (
                    <li
                      key={x.id}
                      className="flex items-start gap-3 px-3 py-2.5"
                    >
                      <ShieldOffIcon className="mt-0.5 size-4 shrink-0 text-warning-text" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                          {x.targetId.startsWith("pl-") ? (
                            <Link
                              href={`/cicd/pipelines/${x.targetId}`}
                              className="underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-foreground"
                            >
                              {targetName(x.targetId)}
                            </Link>
                          ) : (
                            <span className="font-mono text-xs">
                              {targetName(x.targetId)}
                            </span>
                          )}
                          <span
                            className={cn(
                              "text-xs font-normal tabular-nums",
                              expired
                                ? "text-muted-foreground line-through"
                                : "text-warning-text"
                            )}
                            title={formatDate(x.expiresAt)}
                          >
                            {expired
                              ? "expired"
                              : `expires ${formatUntil(x.expiresAt, now)}`}
                          </span>
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {x.reason}
                        </p>
                        <UserChip userId={x.grantedById} size="xs" />
                      </div>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => revoke(x)}
                        aria-label={`Revoke exemption for ${targetName(x.targetId)}`}
                      >
                        <XIcon /> Revoke
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
            {adding && (
              <ExemptionForm
                gate={gate}
                targets={[
                  {
                    label: "Repositories",
                    items: repos.map((r) => ({
                      value: r.id,
                      label: r.fullName,
                    })),
                  },
                  {
                    label: "Pipelines",
                    items: pipelines.map((p) => ({
                      value: p.id,
                      label: p.name,
                    })),
                  },
                ]}
                onDone={() => setAdding(false)}
              />
            )}
          </section>
        </div>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          <Button
            variant="ghost"
            render={<Link href={auditHref("cicd", gate.name)} />}
            nativeButton={false}
          >
            <HistoryIcon /> Audit trail
          </Button>
        }
      />
      {dialog}
    </>
  )
}

function ExemptionForm({
  gate,
  targets,
  onDone,
}: {
  gate: PolicyGate
  targets: { label: string; items: { value: string; label: string }[] }[]
  onDone: () => void
}) {
  const [targetId, setTargetId] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [days, setDays] = React.useState("14")
  const flat = targets.flatMap((t) => t.items)
  const duplicate = gate.exemptions.some((x) => x.targetId === targetId)
  const valid = Boolean(targetId) && reason.trim().length >= 10 && !duplicate

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const label = flat.find((t) => t.value === targetId)?.label ?? targetId
    const exemption: GateExemption = {
      id: nextId(
        "exm-",
        gateStore.get().flatMap((g) => g.exemptions.map((x) => x.id))
      ),
      targetId,
      reason: reason.trim(),
      grantedById: currentUser.id,
      expiresAt: addDays(engineNow(), Number(days)),
    }
    gateStore.patch(gate.id, (g) => ({
      ...g,
      exemptions: [...g.exemptions, exemption],
      updatedAt: engineNow().toISOString(),
    }))
    logCicd({
      action: "cicd.gate.exemption-granted",
      target: gateTarget(gate),
      summary: `Exempted ${label} from ${gate.name} for ${days} days`,
      after: label,
      reason: exemption.reason,
    })
    toast.warning("Exemption granted", {
      description: `${label} skips ${gate.name} for ${days} days.`,
    })
    onDone()
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-lg border bg-muted/30 p-4"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Field>
          <FieldLabel htmlFor="exemption-target">Exempt</FieldLabel>
          <Select
            items={flat}
            value={targetId}
            onValueChange={(v) => setTargetId(String(v ?? ""))}
          >
            <SelectTrigger id="exemption-target" className="w-full">
              <SelectValue placeholder="Repository or pipeline" />
            </SelectTrigger>
            <SelectContent>
              {targets.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.items.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="exemption-expiry">Expires in</FieldLabel>
          <Select
            items={expiryItems}
            value={days}
            onValueChange={(v) => v && setDays(String(v))}
          >
            <SelectTrigger id="exemption-expiry" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {expiryItems.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="exemption-reason">Reason</FieldLabel>
        <Textarea
          id="exemption-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder="Why this is safe to skip, and what ends the exemption."
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {duplicate
            ? "That target already has an exemption."
            : "Recorded in the audit trail with your name. At least 10 characters."}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!valid}>
            Grant exemption
          </Button>
        </div>
      </div>
    </form>
  )
}
