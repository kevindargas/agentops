"use client"

import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon, CheckCircle2Icon, ShieldCheckIcon } from "lucide-react"

import { Eyebrow } from "@/components/shared/eyebrow"
import { toneClasses, type Tone } from "@/components/shared/status-badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  compliancePosture,
  gateCategories,
  type PostureCheck,
} from "@/lib/data/cicd"

import { MeterRing, scoreTone, toneFill } from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  gateStore,
  repoStore,
  secretStore,
} from "../store"

/** Where each posture check is fixed. */
const fixFor: Record<string, { href: string; label: string }> = {
  "branch-protection": {
    href: "/cicd/controls?tab=branches",
    label: "Branch protection",
  },
  "signed-commits": {
    href: "/cicd/controls?tab=branches",
    label: "Branch protection",
  },
  "admin-enforcement": {
    href: "/cicd/controls?tab=branches",
    label: "Branch protection",
  },
  "signed-artifacts": { href: "/cicd/artifacts", label: "Artifacts" },
  provenance: { href: "/cicd/artifacts", label: "Artifacts" },
  "no-live-criticals": { href: "/cicd/artifacts", label: "Artifacts" },
  "secret-rotation": {
    href: "/cicd/controls?tab=secrets",
    label: "Secrets",
  },
  "production-protection": {
    href: "/cicd/environments",
    label: "Environments",
  },
  "gates-enforced": { href: "/cicd/controls", label: "Policy gates" },
}

const noun: Record<string, [string, string]> = {
  "branch-protection": ["repository", "repositories"],
  "signed-commits": ["repository", "repositories"],
  "admin-enforcement": ["repository", "repositories"],
  "signed-artifacts": ["image", "images"],
  provenance: ["image", "images"],
  "no-live-criticals": ["deployed artifact", "deployed artifacts"],
  "secret-rotation": ["secret", "secrets"],
  "production-protection": ["environment", "environments"],
  "gates-enforced": ["gate", "gates"],
}

/**
 * Compliance posture: one score, and under it exactly what is costing
 * points, worst first, each row linking to the control that fixes it. Reads
 * the live stores, so tightening a gate or rotating a secret moves the dial.
 */
export function PostureHeader() {
  const posture = compliancePosture({
    repositories: repoStore.use(),
    gates: gateStore.use(),
    secrets: secretStore.use(),
    artifacts: artifactStore.use(),
    environments: environmentStore.use(),
    deployments: deploymentStore.use(),
  })
  const applicable = posture.checks.filter((c) => c.total > 0)
  const totalWeight = applicable.reduce((s, c) => s + c.weight, 0)
  const lost = (c: PostureCheck) =>
    ((1 - c.passed / c.total) * c.weight * 100) / Math.max(1, totalWeight)
  const failing = applicable
    .filter((c) => c.passed < c.total)
    .sort((a, b) => lost(b) - lost(a))
  const met = applicable.length - failing.length

  const categories = gateCategories.map((category) => {
    const checks = applicable.filter((c) => c.category === category)
    const weight = checks.reduce((s, c) => s + c.weight, 0)
    const earned = checks.reduce(
      (s, c) => s + (c.passed / c.total) * c.weight,
      0
    )
    return {
      category,
      pct: weight ? Math.round((earned / weight) * 100) : 100,
    }
  })

  return (
    <Card data-slot="posture" className="py-0">
      <CardContent className="grid gap-0 p-0 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center gap-6 border-b p-5 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-4">
            <MeterRing
              value={posture.score}
              size={104}
              caption="/ 100"
              label="Compliance posture"
            />
            <div className="min-w-0 space-y-1">
              <Eyebrow>Compliance posture</Eyebrow>
              <p className="text-sm leading-snug font-medium">
                {failing.length === 0
                  ? "Every control is fully met."
                  : `${met} of ${applicable.length} controls fully met.`}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Weighted across branch rules, artifact integrity, secret hygiene
                and deployment gates.
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3">
            {categories.map((c) => (
              <div key={c.category} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <dt className="truncate text-muted-foreground">
                    {c.category}
                  </dt>
                  <dd className="font-medium tabular-nums">{c.pct}%</dd>
                </div>
                <div
                  aria-hidden
                  className="mt-1 h-1 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      toneFill[scoreTone(c.pct)]
                    )}
                    style={{ width: `${c.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex min-w-0 flex-col p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold tracking-tight">
              {failing.length ? "What is costing points" : "Nothing to fix"}
            </h2>
            {failing.length > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {100 - posture.score} point
                {100 - posture.score === 1 ? "" : "s"} to recover
              </span>
            )}
          </div>
          {failing.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheckIcon className="size-4 text-success-text" />
              All {applicable.length} controls pass for every repository,
              artifact, secret and environment.
            </p>
          ) : (
            <ul className="mt-2 divide-y">
              {failing.map((c) => (
                <DragRow key={c.id} check={c} points={lost(c)} />
              ))}
            </ul>
          )}
          {failing.length > 0 && met > 0 && (
            <p className="mt-auto flex items-start gap-1.5 pt-3 text-xs leading-relaxed text-muted-foreground">
              <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-success-text" />
              <span>
                Fully met:{" "}
                {applicable
                  .filter((c) => c.passed === c.total)
                  .map((c) => c.label.toLowerCase())
                  .join(" · ")}
                .
              </span>
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function DragRow({ check, points }: { check: PostureCheck; points: number }) {
  const fix = fixFor[check.id] ?? { href: "/cicd/controls", label: "Controls" }
  const missing = check.total - check.passed
  const [one, many] = noun[check.id] ?? ["item", "items"]
  const ratio = check.passed / check.total
  const tone: Tone = ratio >= 0.9 ? "warning" : "danger"
  return (
    <li>
      <Link
        href={fix.href}
        className="group/drag grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-md py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:grid-cols-[minmax(0,1fr)_7rem_4.5rem_auto]"
      >
        <span className="flex min-w-0 flex-col gap-x-2 sm:flex-row sm:items-baseline">
          <span className="truncate text-sm font-medium">{check.label}</span>
          <span className="truncate text-xs text-muted-foreground">
            {missing} {missing === 1 ? one : many} short · {fix.label}
          </span>
        </span>
        <span className="hidden items-center gap-2 sm:flex">
          <span
            aria-hidden
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <span
              className={cn("block h-full rounded-full", toneFill[tone])}
              style={{ width: `${ratio * 100}%` }}
            />
          </span>
          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
            {check.passed}/{check.total}
          </span>
        </span>
        <span
          className={cn(
            "hidden text-right text-xs font-medium tabular-nums sm:block",
            toneClasses[tone].text
          )}
        >
          -{points < 1 ? points.toFixed(1) : Math.round(points * 10) / 10} pts
        </span>
        <ArrowRightIcon className="size-4 -translate-x-1 text-muted-foreground opacity-60 transition-[opacity,transform] group-hover/drag:translate-x-0 group-hover/drag:opacity-100 motion-reduce:transition-none" />
      </Link>
    </li>
  )
}
