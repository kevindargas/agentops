"use client"

import { tierLabel } from "../kit"
import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { SearchIcon, ShieldQuestionIcon } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Section } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { gateCategories, type PolicyGate } from "@/lib/data/cicd"

import { TimeAgo } from "../kit"
import { gateStore, runStore } from "../store"
import {
  EnforcementControl,
  enforcementIcon,
  gateActivity,
  useEnforcementChange,
} from "./enforcement-control"
import {
  enforcementLabel,
  enforcementMeaning,
  enforcementOrder,
  tierOrder,
} from "./shared"

const ALL = "All"

/**
 * Policy gates as a matrix: a row per gate, a column per environment tier,
 * and in every cell the enforce / warn / off switch itself. Reading across a
 * row shows how a rule tightens towards production; reading down a column
 * shows what a tier is actually held to.
 */
export function GatesMatrix({
  onOpenGate,
}: {
  onOpenGate: (id: string) => void
}) {
  const gates = gateStore.use()
  const [category, setCategory] = React.useState<string>(ALL)
  const [query, setQuery] = React.useState("")
  const { request, dialog } = useEnforcementChange()

  const q = query.trim().toLowerCase()
  const visible = gates.filter(
    (g) =>
      (category === ALL || g.category === category) &&
      (!q ||
        `${g.name} ${g.description} ${g.rule} ${g.id}`
          .toLowerCase()
          .includes(q))
  )
  const groups = gateCategories
    .map((c) => ({
      category: c,
      gates: visible.filter((g) => g.category === c),
    }))
    .filter((g) => g.gates.length > 0)

  const enforcedOnProd = gates.filter(
    (g) => g.enforcement.production === "enforce"
  ).length

  return (
    <Section
      title="Policy gates"
      count={gates.length}
      description={`${enforcedOnProd} of ${gates.length} block on production. Changes apply to the next evaluation; loosening production asks first.`}
      actions={
        <ul className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground lg:flex">
          {enforcementOrder.map((e) => {
            const Icon = enforcementIcon[e]
            return (
              <li
                key={e}
                title={enforcementMeaning[e]}
                className="inline-flex items-center gap-1.5"
              >
                <Icon className="size-3.5" />
                {enforcementLabel[e]}
              </li>
            )
          })}
        </ul>
      }
      className="min-w-0"
    >
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="h-8 w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search gates..."
            aria-label="Search gates"
          />
        </InputGroup>
        <ToggleGroup
          value={[category]}
          onValueChange={(v) => setCategory(String(v[0] ?? ALL))}
          variant="outline"
          size="sm"
          aria-label="Category"
          className="max-w-full overflow-x-auto"
        >
          {[ALL, ...gateCategories].map((c) => (
            <ToggleGroupItem key={c} value={c}>
              {c}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          icon={<ShieldQuestionIcon />}
          title="No gate matches"
          description="Nothing fits that search and category."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("")
                setCategory(ALL)
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="relative overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[60rem] border-collapse text-sm">
            <caption className="sr-only">
              Policy gates and their enforcement per environment tier
            </caption>
            <thead>
              <tr className="border-b bg-muted/40 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                <th
                  scope="col"
                  className="min-w-60 px-5 py-2 text-left font-medium"
                >
                  Gate
                </th>
                {tierOrder.map((t) => (
                  <th
                    key={t}
                    scope="col"
                    className="w-28 px-2 py-2 text-center font-medium"
                  >
                    {tierLabel[t]}
                  </th>
                ))}
                <th
                  scope="col"
                  className="w-36 px-3 py-2 text-left font-medium"
                >
                  Pass rate · 30d
                </th>
                <th
                  scope="col"
                  className="w-24 px-3 py-2 text-right font-medium"
                >
                  Blocked
                </th>
                <th
                  scope="col"
                  className="w-32 py-2 pr-5 pl-3 text-left font-medium"
                >
                  Last triggered
                </th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.category} className="border-b last:border-b-0">
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={8}
                    className="px-5 pt-3 pb-1 text-left"
                  >
                    <span className="eyebrow">{group.category}</span>
                  </th>
                </tr>
                {group.gates.map((gate) => (
                  <GateRow
                    key={gate.id}
                    gate={gate}
                    onOpen={onOpenGate}
                    onChange={request}
                  />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {dialog}
    </Section>
  )
}

function GateRow({
  gate,
  onOpen,
  onChange,
}: {
  gate: PolicyGate
  onOpen: (id: string) => void
  onChange: ReturnType<typeof useEnforcementChange>["request"]
}) {
  const runs = runStore.use()
  const activity = gateActivity(gate, runs)
  const quiet = activity.count30d === 0
  return (
    <tr
      data-gate={gate.id}
      className="group/row cursor-pointer transition-colors hover:bg-muted/40"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button,[role=radiogroup]"))
          return
        onOpen(gate.id)
      }}
    >
      <td className="max-w-0 px-5 py-2.5">
        <button
          type="button"
          onClick={() => onOpen(gate.id)}
          className="block max-w-full truncate rounded-xs text-left text-sm font-medium underline decoration-transparent underline-offset-4 outline-none group-hover/row:decoration-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {gate.name}
        </button>
        <p className="truncate text-xs text-muted-foreground">
          {gate.exemptions.length > 0 && (
            <span className="mr-1.5 font-medium text-warning-text">
              {gate.exemptions.length} exemption
              {gate.exemptions.length === 1 ? "" : "s"} ·
            </span>
          )}
          {gate.description}
        </p>
      </td>
      {tierOrder.map((tier) => (
        <td key={tier} className="px-2 py-2.5 text-center">
          <EnforcementControl
            compact
            value={gate.enforcement[tier]}
            label={`${gate.name} on ${tierLabel[tier]}`}
            onChange={(next) =>
              onChange({ gate, tier, next, blocked30d: activity.blocked })
            }
          />
        </td>
      ))}
      <td className="px-3 py-2.5">
        {quiet ? (
          <span className="text-xs text-muted-foreground">Not evaluated</span>
        ) : (
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <span
                className={cn(
                  "block h-full rounded-full",
                  activity.passRatePct >= 99
                    ? "bg-success"
                    : activity.passRatePct >= 95
                      ? "bg-warning"
                      : "bg-destructive"
                )}
                style={{ width: `${activity.passRatePct}%` }}
              />
            </span>
            <span className="w-12 text-right text-xs tabular-nums">
              {activity.passRatePct}%
            </span>
          </span>
        )}
      </td>
      <td className="px-3 py-2.5 text-right">
        {activity.blocked > 0 ? (
          <Link
            href={`/cicd/runs?gate=${gate.id}`}
            title={`Runs blocked by ${gate.name}`}
            className="rounded-xs text-sm font-medium text-danger-text tabular-nums underline decoration-transparent underline-offset-4 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {activity.blocked} run{activity.blocked === 1 ? "" : "s"}
          </Link>
        ) : (
          <span className="text-sm text-muted-foreground tabular-nums">0</span>
        )}
      </td>
      <td className="py-2.5 pr-5 pl-3">
        {activity.lastTriggered ? (
          <Link
            href={`/cicd/runs/${activity.lastTriggered.runId}`}
            className="rounded-xs text-xs text-muted-foreground underline decoration-transparent underline-offset-4 outline-none hover:text-foreground hover:decoration-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <TimeAgo iso={activity.lastTriggered.at} />
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">Never</span>
        )}
      </td>
    </tr>
  )
}
