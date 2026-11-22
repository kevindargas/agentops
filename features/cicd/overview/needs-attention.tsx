"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  BugIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CpuIcon,
  KeyRoundIcon,
  PartyPopperIcon,
  ServerIcon,
  ShieldAlertIcon,
  ShuffleIcon,
  SnowflakeIcon,
  UserCheckIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react"

import { CountPill } from "@/components/shared/count-pill"
import { EmptyState } from "@/components/shared/empty-state"
import { toneClasses, type Tone } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import type {
  AttentionItem,
  AttentionKind,
  AttentionSeverity,
} from "./selectors"

const kindIcon: Record<AttentionKind, LucideIcon> = {
  approval: UserCheckIcon,
  pipeline: WorkflowIcon,
  environment: ServerIcon,
  freeze: SnowflakeIcon,
  secret: KeyRoundIcon,
  gate: ShieldAlertIcon,
  vulnerability: BugIcon,
  flaky: ShuffleIcon,
  runner: CpuIcon,
}

const severityTone: Record<AttentionSeverity, Tone> = {
  critical: "danger",
  warning: "warning",
  info: "info",
}

const severityLabel: Record<AttentionSeverity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Heads-up",
}

type Filter = "all" | AttentionSeverity

const COLLAPSED = 7

/**
 * Ranked work list derived from the stores: what is broken, exposed or
 * waiting on a decision anywhere on the delivery path. Each row links to the
 * exact record or sheet where it gets fixed.
 */
export function NeedsAttention({
  items,
  className,
}: {
  items: AttentionItem[]
  className?: string
}) {
  const [filter, setFilter] = React.useState<Filter>("all")
  const [expanded, setExpanded] = React.useState(false)
  const count = (s: AttentionSeverity) =>
    items.filter((i) => i.severity === s).length
  const critical = count("critical")
  const warning = count("warning")
  const info = count("info")
  const filtered =
    filter === "all" ? items : items.filter((i) => i.severity === filter)
  const hidden = Math.max(0, filtered.length - COLLAPSED)

  const filters: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "All", count: items.length },
    { value: "critical", label: "Critical", count: critical },
    { value: "warning", label: "Warning", count: warning },
    { value: "info", label: "Info", count: info },
  ]

  return (
    <Card className={cn("gap-0", className)}>
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-2">
          Needs attention
          {items.length > 0 && (
            <CountPill
              count={items.length}
              size="default"
              tone={critical ? "danger" : warning ? "warning" : "muted"}
              label="items"
            />
          )}
        </CardTitle>
        <CardDescription>Ranked by risk to production</CardDescription>
      </CardHeader>

      {items.length > 0 && (
        <div className="border-b px-(--card-spacing) py-2">
          <ToggleGroup
            value={[filter]}
            onValueChange={(next) => {
              if (!next[0]) return
              setFilter(next[0] as Filter)
              setExpanded(false)
            }}
            size="sm"
            spacing={0}
            variant="outline"
            aria-label="Filter by severity"
            className="w-full"
          >
            {filters.map((f) => (
              <ToggleGroupItem
                key={f.value}
                value={f.value}
                aria-label={`${f.label}, ${f.count}`}
                className="min-w-0 flex-1 gap-1.5 px-1.5 text-xs"
              >
                <span className="truncate">{f.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {f.count}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          bare
          size="sm"
          icon={<PartyPopperIcon />}
          title="All clear"
          description="No failing default branches, pending approvals, expiring secrets or exposed artifacts."
          className="flex-1"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          bare
          size="sm"
          title={`No ${severityLabel[filter as AttentionSeverity].toLowerCase()} items`}
          description="Nothing at this severity right now."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFilter("all")}
            >
              Show all {items.length}
            </Button>
          }
          className="flex-1"
        />
      ) : (
        <div className="relative flex-1 xl:min-h-96">
          <ul className="divide-y xl:absolute xl:inset-0 xl:overflow-y-auto xl:overscroll-contain">
            {filtered.map((item, index) => {
              const Icon = kindIcon[item.kind]
              const tone = severityTone[item.severity]
              return (
                <li
                  key={item.id}
                  data-attention={item.kind}
                  className={cn(
                    !expanded && index >= COLLAPSED && "max-xl:hidden"
                  )}
                >
                  <Link
                    href={item.href}
                    className="group/att flex items-start gap-3 px-(--card-spacing) py-2.5 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/60"
                  >
                    <span
                      className={cn(
                        "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md",
                        toneClasses[tone].soft
                      )}
                    >
                      <Icon aria-hidden className="size-3.5" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="line-clamp-2 text-sm leading-snug font-medium">
                        <span className="sr-only">
                          {severityLabel[item.severity]}:{" "}
                        </span>
                        {item.title}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {item.detail}
                      </span>
                    </span>
                    <span className="mt-1 inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors group-hover/att:text-foreground group-focus-visible/att:text-foreground">
                      {item.action}
                      <ChevronRightIcon className="size-3.5 transition-transform group-hover/att:translate-x-0.5 motion-reduce:transition-none" />
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {hidden > 0 && (
        <div className="mt-auto border-t px-(--card-spacing) py-2 xl:hidden">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="w-full text-muted-foreground"
          >
            {expanded ? "Show fewer" : `Show ${hidden} more`}
            <ChevronDownIcon
              className={cn(
                "transition-transform motion-reduce:transition-none",
                expanded && "rotate-180"
              )}
            />
          </Button>
        </div>
      )}
    </Card>
  )
}
