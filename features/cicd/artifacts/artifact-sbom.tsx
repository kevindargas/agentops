"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { ScaleIcon, SearchIcon, XIcon } from "lucide-react"

import { DonutChart, type DonutDatum } from "@/components/charts/donut-chart"
import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { StateBadge } from "@/components/shared/status-badge"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import type { Artifact } from "@/lib/data/cicd"
import { MonoTag } from "@/features/cicd/kit"

import { flaggedLicenses, licenseFlag } from "./selectors"

const flagLabel = { blocked: "Not on allowlist", review: "Needs review" }
const flagTone = { blocked: "danger", review: "warning" } as const

/** Largest five licenses plus "Other", in fixed chart-token order. */
function licenseSlices(artifact: Artifact): DonutDatum[] {
  const sorted = [...artifact.sbom.licenses].sort((a, b) => b.count - a.count)
  const top = sorted.slice(0, 5)
  const rest = sorted.slice(5).reduce((s, l) => s + l.count, 0)
  const slices = top.map((l, i) => ({
    key: `license-${i}`,
    label: l.license,
    value: l.count,
    color: `var(--chart-${i + 1})`,
  }))
  if (rest > 0)
    slices.push({
      key: "license-other",
      label: `Other (${sorted.length - 5})`,
      value: rest,
      color: "var(--chart-6)",
    })
  return slices
}

/**
 * Software bill of materials: license mix as a donut whose legend doubles as
 * the table, the licenses the allowlist gate objects to, and a searchable list
 * of the direct components the scanner recorded.
 */
export function ArtifactSbom({ artifact }: { artifact: Artifact }) {
  const [query, setQuery] = React.useState("")
  const flagged = flaggedLicenses(artifact)
  const q = query.trim().toLowerCase()
  const components = artifact.sbom.sample.filter(
    (c) =>
      !q ||
      `${c.name} ${c.version} ${c.license} ${c.type}`.toLowerCase().includes(q)
  )

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Eyebrow as="h3">License mix</Eyebrow>
          <p className="text-xs text-muted-foreground">
            {artifact.sbom.format} · {artifact.sbom.licenses.length} licenses
          </p>
        </div>
        <DonutChart
          data={licenseSlices(artifact)}
          height={168}
          centerLabel="components"
          centerValue={artifact.sbom.components.toLocaleString()}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Eyebrow as="h3">Flagged licenses</Eyebrow>
          <Link
            href="/cicd/controls?gate=gate-license-allowlist"
            className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            License allowlist gate
          </Link>
        </div>
        {flagged.length === 0 ? (
          <p className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground">
            <ScaleIcon aria-hidden className="size-4 text-success" />
            Every license in this artifact is on the allowlist.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {flagged.map((l) => (
              <li
                key={l.license}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5"
              >
                <span className="font-mono text-xs font-medium">
                  {l.license}
                </span>
                <StateBadge
                  state={flagLabel[l.flag]}
                  tone={flagTone[l.flag]}
                  size="sm"
                />
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {l.count === undefined
                    ? "Base image layer"
                    : `${l.count} ${l.count === 1 ? "component" : "components"}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow as="h3">Direct components</Eyebrow>
            <p className="mt-1 text-xs text-muted-foreground">
              {artifact.sbom.sample.length} direct of{" "}
              {artifact.sbom.components.toLocaleString()} total; transitive
              components are in the exported SBOM.
            </p>
          </div>
          <InputGroup className="h-8 w-full sm:w-56">
            <InputGroupAddon>
              <SearchIcon className="size-4 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search components…"
              aria-label="Search components"
              className="text-sm"
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>
        {components.length === 0 ? (
          <EmptyState
            size="sm"
            title="No components match"
            description={`Nothing among the direct components matches "${query}".`}
          />
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {components.map((c) => {
              const flag = licenseFlag(c.license)
              return (
                <li
                  key={`${c.name}@${c.version}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,11rem)]"
                >
                  <div className="min-w-0">
                    <p
                      title={c.name}
                      className="truncate font-mono text-xs font-medium"
                    >
                      {c.name}
                    </p>
                    <p className="text-2xs text-muted-foreground capitalize">
                      {c.type === "os" ? "OS / base image" : c.type}
                    </p>
                  </div>
                  <MonoTag
                    value={c.version}
                    className="justify-self-end sm:justify-self-start"
                  />
                  <span
                    title={c.license}
                    className={cn(
                      "col-span-2 truncate font-mono text-2xs sm:col-span-1 sm:text-right",
                      flag === "blocked"
                        ? "text-danger-text"
                        : flag === "review"
                          ? "text-warning-text"
                          : "text-muted-foreground"
                    )}
                  >
                    {c.license}
                    {flag && ` · ${flagLabel[flag].toLowerCase()}`}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
