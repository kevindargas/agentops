"use client"

import { cn } from "cn"
import { LockIcon, ShieldCheckIcon, SnowflakeIcon } from "lucide-react"

import { toneClasses } from "@/components/shared/status-badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { Artifact, CicdEnvironment } from "@/lib/data/cicd"
import {
  SegmentBar,
  environmentTierLabel,
  environmentTierTone,
} from "@/features/cicd/kit"

import { environmentExposure, severities, severityTone } from "./selectors"

/**
 * Runtime exposure: one tile per environment with what it runs and the open
 * findings in exactly those artifacts. This is the registry's "what needs me
 * first": a critical finding matters most where it is running. A tile is a
 * toggle that filters the table to that environment.
 */
export function ExposureStrip({
  artifacts,
  environments,
  frozenEnvIds,
  selectedEnvId,
  onSelect,
}: {
  artifacts: Artifact[]
  environments: CicdEnvironment[]
  frozenEnvIds: Set<string>
  selectedEnvId: string | null
  onSelect: (envId: string | null) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Runtime exposure</CardTitle>
        <CardDescription>
          Open findings in what each environment runs right now. Select an
          environment to filter the registry to it.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container/exposure">
        <ul className="grid grid-cols-2 gap-2.5 @xl/exposure:grid-cols-4 @4xl/exposure:grid-cols-7">
          {environments.map((env) => {
            const x = environmentExposure(env.id, artifacts)
            const selected = selectedEnvId === env.id
            const worst = severities.find((s) => x.counts[s] > 0)
            const [lane, short] = env.name.split(" · ")
            return (
              <li key={env.id} className="min-w-0">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(selected ? null : env.id)}
                  className={cn(
                    "flex h-full w-full min-w-0 flex-col gap-2.5 rounded-lg border bg-card p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected && "border-foreground/40 bg-muted/50"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2 shrink-0 rounded-[2px]",
                        toneClasses[environmentTierTone(env.tier)].dot
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">
                      {short ?? env.name}
                    </span>
                    {env.lock && (
                      <LockIcon
                        aria-label="Locked"
                        className="size-3 shrink-0 text-muted-foreground"
                      />
                    )}
                    {frozenEnvIds.has(env.id) && (
                      <SnowflakeIcon
                        aria-label="Deploy freeze active"
                        className="size-3 shrink-0 text-muted-foreground"
                      />
                    )}
                  </span>
                  <span className="flex items-baseline justify-between gap-1.5">
                    <span className="flex items-baseline gap-1.5">
                      <span className="text-xl leading-none font-semibold tracking-tight tabular-nums">
                        {x.open}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        open
                      </span>
                    </span>
                    {worst === "Critical" || worst === "High" ? (
                      <span
                        className={cn(
                          "shrink-0 text-2xs font-medium tabular-nums",
                          toneClasses[severityTone[worst]].text
                        )}
                      >
                        {x.counts[worst]} {worst.toLowerCase()}
                      </span>
                    ) : (
                      <ShieldCheckIcon
                        aria-label="No critical or high findings"
                        className="size-3.5 shrink-0 self-center text-success"
                      />
                    )}
                  </span>
                  <SegmentBar
                    size="sm"
                    ariaLabel={`Open findings running in ${env.name}`}
                    segments={severities.map((s) => ({
                      label: s,
                      value: x.counts[s],
                      tone: severityTone[s],
                    }))}
                  />
                  <span className="flex min-w-0 items-center justify-between gap-2 text-2xs text-muted-foreground">
                    <span className="truncate tabular-nums">
                      {short ? lane : environmentTierLabel(env.tier)} ·{" "}
                      {x.running.length}{" "}
                      {x.running.length === 1 ? "artifact" : "artifacts"}
                    </span>
                    {x.unsigned > 0 && (
                      <span className="shrink-0 font-medium text-danger-text">
                        {x.unsigned} unsigned
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
