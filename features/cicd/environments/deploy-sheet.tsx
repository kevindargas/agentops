"use client"

import * as React from "react"
import { cn } from "cn"
import {
  ArrowRightIcon,
  BanIcon,
  GitCommitHorizontalIcon,
  RocketIcon,
  ShieldQuestionIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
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
import {
  activeFreezeFor,
  strategyFor,
  type Artifact,
  type DeployStrategy,
} from "@/lib/data/cicd"
import { getChange } from "@/lib/data/itsm"
import { timeAgo } from "@/lib/format"

import {
  checkDeployment,
  describeBlocked,
  startDeployment,
  useEngineNow,
} from "../engine"
import { BranchChip, MonoTag, shortSha } from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  gateStore,
  runStore,
  secretStore,
} from "../store"
import { useLatched, type DeployRequest } from "./actions"
import {
  ArtifactFacts,
  LiveEnvChip,
  PreflightList,
  ServiceName,
  StrategySteps,
} from "./parts"
import {
  imagesOf,
  preflightChecks,
  preflightSummary,
  repoName,
  strategyOptions,
} from "./selectors"

const CHANGE_PATTERN = /^CHG\d{7}$/

/**
 * Promote / deploy flow: where it goes, what ships, a pre-flight checklist
 * computed from the live stores with the engine's own rules, the rollout
 * strategy and an optional change request. Submits `startDeployment`.
 */
export function DeploySheet({
  request,
  onClose,
  onRequested,
}: {
  request: DeployRequest | null
  onClose: () => void
  /** Called after a deployment was created that waits on approval. */
  onRequested: () => void
}) {
  const shown = useLatched(request)
  return (
    <Sheet open={request !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {shown && (
          <DeployForm
            key={`${shown.repoId}:${shown.targetEnvId}:${shown.artifactId ?? ""}`}
            request={shown}
            onClose={onClose}
            onRequested={onRequested}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function DeployForm({
  request,
  onClose,
  onRequested,
}: {
  request: DeployRequest
  onClose: () => void
  onRequested: () => void
}) {
  const envs = environmentStore.use()
  const artifacts = artifactStore.use()
  const deployments = deploymentStore.use()
  const gates = gateStore.use()
  const freezes = freezeWindowStore.use()
  const runs = runStore.use()
  const secrets = secretStore.use()
  const now = useEngineNow()

  const target = envs.find((e) => e.id === request.targetEnvId)
  const source = envs.find((e) => e.id === request.sourceEnvId)
  const images = React.useMemo(
    () => imagesOf(request.repoId, artifacts).reverse(),
    [request.repoId, artifacts]
  )
  const running = deployments
    .filter(
      (d) =>
        d.envId === request.targetEnvId &&
        d.repoId === request.repoId &&
        d.status === "Succeeded"
    )
    .sort((a, b) =>
      (b.finishedAt ?? b.startedAt).localeCompare(a.finishedAt ?? a.startedAt)
    )[0]

  const [artifactId, setArtifactId] = React.useState(
    request.artifactId ?? images[0]?.id ?? ""
  )
  const [strategy, setStrategy] = React.useState<DeployStrategy>(
    target ? strategyFor(target, request.repoId) : "Rolling"
  )
  const [change, setChange] = React.useState("")

  const artifact = images.find((a) => a.id === artifactId)
  if (!target || !artifact)
    return (
      <>
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle>Nothing to deploy</SheetTitle>
          <SheetDescription>
            {target
              ? `${repoName(request.repoId)} has no container image in the registry yet.`
              : "The environment no longer exists."}
          </SheetDescription>
        </SheetHeader>
        <SheetBody />
        <SheetFooterActions />
      </>
    )

  const changeNumber = change.trim().toUpperCase()
  const changeValid = !changeNumber || CHANGE_PATTERN.test(changeNumber)
  const linkedChange = changeValid && changeNumber ? changeNumber : undefined
  const build = runs.find((r) => r.id === artifact.runId)
  const input = {
    env: target,
    artifact,
    branch: build?.branch,
    changeNumber: linkedChange,
    gates,
    freezeWindows: freezes,
    at: now,
  }
  const checks = preflightChecks(input)
  const summary = preflightSummary(checks)
  const blocked = checkDeployment(input)

  // Builds that ship: everything after what the target runs, up to the pick.
  const ordered = [...images].reverse()
  const toIndex = ordered.findIndex((a) => a.id === artifact.id)
  const fromIndex = running
    ? ordered.findIndex((a) => a.id === running.artifactId)
    : -1
  const shipping: Artifact[] =
    toIndex > fromIndex
      ? ordered.slice(Math.max(fromIndex + 1, toIndex - 11), toIndex + 1)
      : [artifact]
  const direction =
    !running || fromIndex < 0
      ? "first"
      : toIndex > fromIndex
        ? "forward"
        : toIndex === fromIndex
          ? "same"
          : "back"

  const canarySteps = secrets.find(
    (s) =>
      s.name === "CANARY_STEPS" &&
      s.kind === "variable" &&
      s.scopeTargetId === target.id
  )?.value
  const options = strategyOptions(canarySteps).filter(
    (o) => o.value !== "Recreate" || target.tier === "shadow"
  )
  const picked = options.find((o) => o.value === strategy) ?? options[0]
  const needsApproval = target.protection.requiredApprovals > 0
  const freeze = activeFreezeFor(target.id, freezes, now)
  const suggestions = [
    ...new Set(
      (freeze?.exceptions ?? [])
        .map((x) => x.changeNumber)
        .filter((n): n is string => Boolean(n))
    ),
  ]
  const service = repoName(request.repoId)

  function submit() {
    if (!target || !artifact) return
    const result = startDeployment(target.id, {
      artifactId: artifact.id,
      strategy: picked.value,
      changeNumber: linkedChange,
      note: source
        ? `Promoted from ${source.name}.`
        : "Deployed from the registry.",
    })
    if (!result.ok) {
      toast.error("Deployment refused", {
        description: describeBlocked(result.blocked),
      })
      return
    }
    const dep = result.value
    onClose()
    if (dep.status === "Waiting approval") {
      toast(`${dep.id} waits for approval`, {
        description: `${service} ${dep.version} to ${target.name} needs ${dep.requiredApprovals} approval${dep.requiredApprovals === 1 ? "" : "s"} before the ${dep.strategy.toLowerCase()} rollout starts.`,
        action: { label: "Open approvals", onClick: onRequested },
        duration: 10_000,
      })
    } else {
      toast.success(`${dep.id} is rolling out`, {
        description: `${service} ${dep.version} to ${target.name}, ${dep.strategy.toLowerCase()} strategy.`,
      })
    }
  }

  const artifactItems = images.slice(0, 14).map((a) => ({
    value: a.id,
    label: `${a.version} · built ${timeAgo(a.createdAt, now)}${a.quarantined ? " · quarantined" : ""}${a.id === running?.artifactId ? " · running in target" : ""}`,
  }))
  if (!artifactItems.some((i) => i.value === artifact.id))
    artifactItems.push({ value: artifact.id, label: artifact.version })

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5 pr-12">
        <div className="flex flex-col gap-1">
          <Eyebrow as="span">{source ? "Promote" : "Deploy"}</Eyebrow>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <ServiceName repoId={request.repoId} className="text-base" />
            <MonoTag value={artifact.version} />
          </SheetTitle>
          <SheetDescription className="sr-only">
            Review what ships to {target.name}, the pre-flight checks and the
            rollout strategy.
          </SheetDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {source ? (
            <LiveEnvChip env={source} />
          ) : (
            <span className="inline-flex h-5 items-center rounded-md border border-dashed px-1.5 font-medium">
              Registry
            </span>
          )}
          <ArrowRightIcon className="size-3.5" aria-label="to" />
          <LiveEnvChip env={target} />
          <span className="ml-1">
            {direction === "first"
              ? "First deployment here"
              : direction === "same"
                ? `Redeploys ${running?.version}`
                : direction === "back"
                  ? `Older than ${running?.version}, which runs there now`
                  : `Replaces ${running?.version}`}
          </span>
        </div>
      </SheetHeader>

      <SheetBody className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <Eyebrow as="h3">What ships</Eyebrow>
          <Field>
            <FieldLabel htmlFor="deploy-artifact">Build</FieldLabel>
            <Select
              value={artifact.id}
              onValueChange={(v) => v && setArtifactId(String(v))}
              items={artifactItems}
            >
              <SelectTrigger id="deploy-artifact" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {artifactItems.map((a) => (
                  <SelectItem key={a.value} value={a.value}>
                    {a.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <ArtifactFacts artifact={artifact} />
          <div className="rounded-lg border">
            <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5 text-xs">
              <span className="font-medium tabular-nums">
                {direction === "back" || direction === "same"
                  ? "Commit at this build"
                  : `${toIndex - fromIndex > shipping.length ? `${toIndex - fromIndex} commits, newest ${shipping.length} shown` : `${shipping.length} commit${shipping.length === 1 ? "" : "s"} included`}`}
              </span>
              {build && <BranchChip branch={build.branch} />}
            </div>
            <ul className="max-h-44 divide-y divide-border/70 overflow-y-auto">
              {[...shipping].reverse().map((a) => {
                const run = runs.find((r) => r.id === a.runId)
                return (
                  <li
                    key={a.id}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs"
                  >
                    <GitCommitHorizontalIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="shrink-0 font-mono text-muted-foreground">
                      {shortSha(a.sha)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {run?.commit.message ?? `Build ${a.version}`}
                    </span>
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                      {a.version}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow as="h3">Pre-flight</Eyebrow>
            <span
              className={cn(
                "text-xs tabular-nums",
                summary.fail
                  ? "font-medium text-danger-text"
                  : "text-muted-foreground"
              )}
            >
              {summary.fail
                ? `${summary.fail} blocking`
                : summary.warn
                  ? `${summary.warn} warning${summary.warn === 1 ? "" : "s"}, none blocking`
                  : "All clear"}
            </span>
          </div>
          <PreflightList checks={checks} />
        </section>

        <section className="flex flex-col gap-3">
          <Eyebrow as="h3">Rollout strategy</Eyebrow>
          <RadioGroup
            value={picked.value}
            onValueChange={(v) => setStrategy(v as DeployStrategy)}
            aria-label="Rollout strategy"
            className="grid gap-2 sm:grid-cols-3"
          >
            {options.map((o) => (
              <label
                key={o.value}
                className={cn(
                  "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition-colors hover:bg-muted/40 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  o.value === picked.value && "border-foreground/30 bg-muted/40"
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <RadioGroupItem value={o.value} />
                  {o.value}
                </span>
                <span className="text-xs text-muted-foreground">
                  {o.summary}
                </span>
              </label>
            ))}
          </RadioGroup>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Steps</span>
            <StrategySteps option={picked} />
            {picked.value === "Canary" && canarySteps && (
              <span className="text-2xs text-muted-foreground">
                from <span className="font-mono">CANARY_STEPS</span>
              </span>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <Eyebrow as="h3">Change request</Eyebrow>
          <Field data-invalid={!changeValid ? true : undefined}>
            <FieldLabel htmlFor="deploy-change">
              Linked change{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </FieldLabel>
            <Input
              id="deploy-change"
              value={change}
              onChange={(e) => setChange(e.target.value)}
              placeholder="CHG0031118"
              className="font-mono"
              aria-invalid={!changeValid ? true : undefined}
              autoComplete="off"
            />
            {!changeValid ? (
              <FieldError>
                Change numbers look like CHG followed by seven digits.
              </FieldError>
            ) : linkedChange ? (
              <FieldDescription>
                {getChange(linkedChange)?.shortDescription ??
                  "Recorded on the deployment and checked against freeze exceptions."}
              </FieldDescription>
            ) : (
              <FieldDescription>
                A change with a freeze exception lets the deployment through an
                active window.
              </FieldDescription>
            )}
          </Field>
          {suggestions.length > 0 && !linkedChange && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              Exceptions on “{freeze?.name}”:
              {suggestions.map((n) => (
                <Button
                  key={n}
                  variant="outline"
                  size="xs"
                  className="font-mono"
                  onClick={() => setChange(n)}
                >
                  {n}
                </Button>
              ))}
            </div>
          )}
        </section>
      </SheetBody>

      {blocked && (
        <div
          role="status"
          className="flex items-start gap-2 border-t bg-destructive/5 px-6 py-3 text-xs"
        >
          <BanIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" />
          <span>
            <span className="font-medium">The engine will refuse this. </span>
            {describeBlocked(blocked)}
          </span>
        </div>
      )}
      <SheetFooterActions
        tertiary={
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
            <ShieldQuestionIcon className="size-3.5" />
            {summary.pass} of {summary.total} checks pass
          </span>
        }
        primary={
          <Button onClick={submit} disabled={Boolean(blocked) || !changeValid}>
            <RocketIcon />
            {needsApproval ? "Request deployment" : "Deploy now"}
          </Button>
        }
      />
    </>
  )
}
