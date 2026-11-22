"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon, RotateCcwIcon, ShieldCheckIcon } from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type {
  Artifact,
  Vulnerability,
  VulnerabilityStatus,
} from "@/lib/data/cicd"
import { formatDate } from "@/lib/format"
import { SegmentBar } from "@/features/cicd/kit"

import {
  acceptRisk,
  reopenFinding,
  riskAcceptanceStore,
  riskKey,
} from "./actions"
import { hasFix, severities, severitySegments, severityTone } from "./selectors"

type StatusFilter = VulnerabilityStatus | "All"

const statusFilters: StatusFilter[] = ["Open", "Accepted risk", "Fixed", "All"]

const expiryItems = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
]

const severityOrder = Object.fromEntries(severities.map((s, i) => [s, i]))

/**
 * Findings of one artifact. Accepting a risk or reopening a finding edits the
 * artifact in `artifactStore`, so the severity bar here, the row in the
 * registry, the exposure strip and the critical-vulnerability gate in the
 * environments pre-flight all move together.
 */
export function ArtifactVulnerabilities({ artifact }: { artifact: Artifact }) {
  const [status, setStatus] = React.useState<StatusFilter>("Open")
  const [fixOnly, setFixOnly] = React.useState(false)
  const [accepting, setAccepting] = React.useState<Vulnerability | null>(null)
  const { byKey } = riskAcceptanceStore.use()

  const all = artifact.vulnerabilities
  const count = (s: StatusFilter) =>
    s === "All" ? all.length : all.filter((v) => v.status === s).length
  const shown = all
    .filter((v) => status === "All" || v.status === status)
    .filter((v) => !fixOnly || hasFix(v))
    .sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity])
  const open = count("Open")
  const fixable = all.filter((v) => v.status === "Open" && hasFix(v)).length

  if (all.length === 0)
    return (
      <EmptyState
        size="sm"
        icon={<ShieldCheckIcon />}
        title="Clean scan"
        description="The last scan reported no known vulnerabilities in this artifact's components."
      />
    )

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm font-medium">
            <span className="text-lg font-semibold tabular-nums">{open}</span>{" "}
            open {open === 1 ? "finding" : "findings"}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {fixable} with a fix available · {count("Accepted risk")} accepted ·{" "}
            {count("Fixed")} fixed
          </p>
        </div>
        <SegmentBar
          size="lg"
          legend
          segments={severitySegments(artifact)}
          ariaLabel="Open findings by severity"
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ToggleGroup
          value={[status]}
          onValueChange={(v) => v[0] && setStatus(v[0] as StatusFilter)}
          aria-label="Filter findings by status"
          className="max-w-full flex-wrap"
        >
          {statusFilters.map((s) => (
            <ToggleGroupItem key={s} value={s} size="sm" className="text-xs">
              {s}
              <span className="text-muted-foreground tabular-nums">
                {count(s)}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch
            id="fix-only"
            size="sm"
            checked={fixOnly}
            onCheckedChange={setFixOnly}
          />
          <Label htmlFor="fix-only" className="text-xs font-normal">
            Fix available
          </Label>
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          size="sm"
          title={
            status === "Open" && !fixOnly ? "Nothing open" : "No findings match"
          }
          description={
            status === "Open" && !fixOnly
              ? "Every finding on this artifact is fixed or carries an accepted risk."
              : "Change the status filter or turn off Fix available."
          }
          action={
            (status !== "All" || fixOnly) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatus("All")
                  setFixOnly(false)
                }}
              >
                Show all findings
              </Button>
            )
          }
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {shown.map((v) => {
            const acceptance = byKey[riskKey(artifact.id, v.id)]
            return (
              <li
                key={v.id}
                data-cve={v.id}
                className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-start sm:gap-4"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StateBadge
                      state={v.severity}
                      tone={severityTone[v.severity]}
                      size="sm"
                    />
                    <span className="font-mono text-xs font-medium">
                      {v.id}
                    </span>
                    {v.status !== "Open" && (
                      <StateBadge state={v.status} size="sm" />
                    )}
                  </div>
                  <p className="text-sm leading-snug">{v.title}</p>
                  <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-xs text-muted-foreground">
                    <span className="truncate text-foreground">
                      {v.package}
                    </span>
                    <span>{v.installedVersion}</span>
                    {v.fixedVersion ? (
                      <>
                        <ArrowRightIcon
                          aria-label="fixed in"
                          className="size-3"
                        />
                        <span className="text-success-text">
                          {v.fixedVersion}
                        </span>
                      </>
                    ) : (
                      <span className="font-sans">· no fix released</span>
                    )}
                  </p>
                  {v.status === "Accepted risk" && (
                    <p className="text-xs text-muted-foreground">
                      {acceptance ? (
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          Accepted by
                          <UserChip
                            userId={acceptance.acceptedById}
                            size="xs"
                          />
                          until {formatDate(acceptance.expiresAt)}:{" "}
                          <span className="text-foreground">
                            {acceptance.reason}
                          </span>
                        </span>
                      ) : (
                        "Risk accepted by the security team at the last review."
                      )}
                    </p>
                  )}
                </div>
                <div className="shrink-0">
                  {v.status === "Open" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAccepting(v)}
                    >
                      Accept risk…
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (reopenFinding(artifact.id, v.id))
                          toast(`${v.id} reopened`, {
                            description: `It counts as an open ${v.severity.toLowerCase()} finding again.`,
                          })
                      }}
                    >
                      <RotateCcwIcon /> Reopen
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        Open critical findings are refused by{" "}
        <Link
          href="/cicd/controls?gate=gate-vuln-critical"
          className="underline underline-offset-4 hover:text-foreground"
        >
          No open critical vulnerabilities
        </Link>{" "}
        when this artifact is deployed. An accepted risk no longer counts as
        open.
      </p>

      <AcceptRiskDialog
        key={accepting?.id ?? "none"}
        artifact={artifact}
        finding={accepting}
        onClose={() => setAccepting(null)}
      />
    </div>
  )
}

function AcceptRiskDialog({
  artifact,
  finding,
  onClose,
}: {
  artifact: Artifact
  finding: Vulnerability | null
  onClose: () => void
}) {
  const [reason, setReason] = React.useState("")
  const [days, setDays] = React.useState("30")
  const valid = reason.trim().length >= 10

  function submit() {
    if (!finding || !valid) return
    const result = acceptRisk(artifact.id, finding.id, {
      reason: reason.trim(),
      days: Number(days),
    })
    if (result)
      toast.success(`Risk accepted for ${finding.id}`, {
        description: `Until ${formatDate(result.expiresAt)}. It no longer counts as an open ${finding.severity.toLowerCase()} finding on this artifact.`,
      })
    onClose()
  }

  return (
    <Dialog open={Boolean(finding)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {finding && (
          <>
            <DialogHeader>
              <DialogTitle>Accept the risk of {finding.id}</DialogTitle>
              <DialogDescription>
                {finding.title} in{" "}
                <span className="font-mono text-xs">{finding.package}</span>.
                {finding.severity === "Critical" &&
                  " This is the finding the critical-vulnerability gate blocks on: accepting it lets this artifact deploy again."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <Field>
                <FieldLabel htmlFor="risk-reason">Reason</FieldLabel>
                <Textarea
                  id="risk-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Why this finding does not apply, or what mitigates it"
                  rows={3}
                  aria-invalid={reason.length > 0 && !valid}
                />
                <FieldDescription
                  className={cn(
                    reason.length > 0 && !valid && "text-danger-text"
                  )}
                >
                  Recorded in the audit log. At least 10 characters.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="risk-expiry">Review again in</FieldLabel>
                <Select
                  items={expiryItems}
                  value={days}
                  onValueChange={(v) => v && setDays(String(v))}
                >
                  <SelectTrigger id="risk-expiry" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {expiryItems.map((i) => (
                      <SelectItem key={i.value} value={i.value}>
                        {i.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={!valid}>
                Accept risk
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
