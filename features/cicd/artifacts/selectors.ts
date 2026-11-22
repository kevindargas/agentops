import {
  cicdDayKeys,
  cicdDayLabel,
  cicdHash,
  openVulnerabilityCounts,
  type Artifact,
  type ArtifactType,
  type Vulnerability,
  type VulnerabilitySeverity,
} from "@/lib/data/cicd"
import { DAY_MS } from "../kit/format"
import { NOW } from "@/lib/data/seed"

import type { Segment } from "@/features/cicd/kit"

/**
 * Selectors for the artifact registry. Everything takes the live list from
 * `artifactStore.use()` so stat cards, the exposure strip, the table and the
 * sheet agree after a mutation.
 */

export const artifactTypes: ArtifactType[] = [
  "Container image",
  "Model bundle",
  "Helm chart",
  "npm package",
  "Python wheel",
]

export const severities: VulnerabilitySeverity[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
]

export const severityTone = {
  Critical: "danger",
  High: "warning",
  Medium: "info",
  Low: "muted",
} as const

/** Last path segment of a registry path: `ghcr.io/agentops/x` reads as `x`. */
export function artifactShortName(name: string) {
  return name.slice(name.lastIndexOf("/") + 1)
}

/** Registry host and namespace, or undefined for bare package names. */
export function artifactRegistry(name: string) {
  const i = name.lastIndexOf("/")
  return i > 0 ? name.slice(0, i) : undefined
}

/** Builds off the default branch are tagged `main-<sha>`; the rest are releases. */
export function artifactChannel(a: Pick<Artifact, "version">) {
  return a.version.startsWith("main-") ? "Main build" : "Release"
}

/** Open findings as `SegmentBar` segments, worst first. */
export function severitySegments(
  a: Pick<Artifact, "vulnerabilities">
): Segment[] {
  const counts = openVulnerabilityCounts(a)
  return severities.map((s) => ({
    label: s,
    value: counts[s],
    tone: severityTone[s],
  }))
}

export function openCount(a: Pick<Artifact, "vulnerabilities">) {
  return a.vulnerabilities.filter((v) => v.status === "Open").length
}

export function hasFix(v: Vulnerability) {
  return Boolean(v.fixedVersion)
}

/** Whole days since the artifact was published, against the demo clock. */
export function artifactAgeDays(a: Pick<Artifact, "createdAt">) {
  return Math.max(
    0,
    Math.floor((NOW.getTime() - new Date(a.createdAt).getTime()) / DAY_MS)
  )
}

/* -------------------------------------------------------------------------- */
/* Registry headline                                                           */
/* -------------------------------------------------------------------------- */

export function registryStats(list: Artifact[]) {
  const deployed = list.filter((a) => a.deployedEnvIds.length > 0)
  const exposure = { Critical: 0, High: 0, Medium: 0, Low: 0 }
  for (const a of deployed) {
    const c = openVulnerabilityCounts(a)
    for (const s of severities) exposure[s] += c[s]
  }
  const unsigned = list.filter((a) => !a.signed)
  return {
    total: list.length,
    images: list.filter((a) => a.type === "Container image").length,
    names: new Set(list.map((a) => a.name)).size,
    storageBytes: list.reduce((s, a) => s + a.sizeBytes, 0),
    unsigned: unsigned.length,
    unsignedDeployed: unsigned.filter((a) => a.deployedEnvIds.length > 0)
      .length,
    belowSlsa2: list.filter((a) => a.slsaLevel < 2).length,
    deployed: deployed.length,
    exposure,
    exposedArtifacts: deployed.filter((a) => {
      const c = openVulnerabilityCounts(a)
      return c.Critical + c.High > 0
    }).length,
    quarantined: list.filter((a) => a.quarantined).length,
  }
}

/** What runs in one environment and how exposed it is. */
export function environmentExposure(envId: string, list: Artifact[]) {
  const running = list.filter((a) => a.deployedEnvIds.includes(envId))
  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 }
  for (const a of running) {
    const c = openVulnerabilityCounts(a)
    for (const s of severities) counts[s] += c[s]
  }
  return {
    running,
    counts,
    open: severities.reduce((s, k) => s + counts[k], 0),
    unsigned: running.filter((a) => !a.signed).length,
    quarantined: running.filter((a) => a.quarantined).length,
  }
}

/* -------------------------------------------------------------------------- */
/* Licenses                                                                    */
/* -------------------------------------------------------------------------- */

export type LicenseFlag = "blocked" | "review"

/**
 * How the license allowlist gate reads a license: strong copyleft is blocked
 * from shipped images, weak copyleft needs a review, everything else passes.
 * The classpath exception is the usual carve-out for JDK base images.
 */
export function licenseFlag(license: string): LicenseFlag | undefined {
  if (/classpath-exception/i.test(license)) return "review"
  if (/^(A?GPL|SSPL)/i.test(license)) return "blocked"
  if (/^(LGPL|MPL|EPL|CDDL)/i.test(license)) return "review"
  return undefined
}

export function flaggedLicenses(a: Pick<Artifact, "sbom">) {
  const names = new Set([
    ...a.sbom.licenses.map((l) => l.license),
    ...a.sbom.sample.map((c) => c.license),
  ])
  const flagged: { license: string; flag: LicenseFlag; count?: number }[] = []
  for (const license of names) {
    const flag = licenseFlag(license)
    if (flag)
      flagged.push({
        license,
        flag,
        count: a.sbom.licenses.find((l) => l.license === license)?.count,
      })
  }
  return flagged.sort((x, y) =>
    x.flag === y.flag ? 0 : x.flag === "blocked" ? -1 : 1
  )
}

/* -------------------------------------------------------------------------- */
/* Pulls                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Daily pulls over the last 30 days. The registry only reports the 30-day
 * total, so the daily shape is spread deterministically from the digest:
 * nothing before the publish day, weekday-heavy, summing to `pulls30d`.
 */
export function pullsDaily(
  a: Pick<Artifact, "digest" | "pulls30d" | "createdAt">
) {
  const days = cicdDayKeys(30)
  const first = a.createdAt.slice(0, 10)
  const weights = days.map((date, i) => {
    if (date < first) return 0
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
    const base = weekday === 0 || weekday === 6 ? 0.35 : 1
    return base * (0.6 + (cicdHash(`${a.digest}:${i}`) % 80) / 100)
  })
  const sum = weights.reduce((s, w) => s + w, 0)
  let left = a.pulls30d
  const live = weights.filter((w) => w > 0).length
  let seen = 0
  return days.map((date, i) => {
    let pulls = 0
    if (weights[i] > 0 && sum > 0) {
      seen++
      pulls =
        seen === live
          ? left
          : Math.min(left, Math.round((a.pulls30d * weights[i]) / sum))
      left -= pulls
    }
    return { date, label: cicdDayLabel(date), pulls }
  })
}

/* -------------------------------------------------------------------------- */
/* Retention                                                                   */
/* -------------------------------------------------------------------------- */

export interface RetentionRule {
  /** Newest versions of each image or package that are always kept. */
  keepLast: number
  /** Versions older than this are eligible once outside `keepLast`. */
  maxAgeDays: number
}

export type RetentionPolicy = Record<ArtifactType, RetentionRule>

export const defaultRetentionPolicy: RetentionPolicy = {
  "Container image": { keepLast: 8, maxAgeDays: 21 },
  "Model bundle": { keepLast: 5, maxAgeDays: 60 },
  "Helm chart": { keepLast: 10, maxAgeDays: 90 },
  "npm package": { keepLast: 10, maxAgeDays: 90 },
  "Python wheel": { keepLast: 10, maxAgeDays: 90 },
}

/** Tags that pin a version: retention never removes it. */
export const pinnedTags = ["stable", "latest", "lts"]

export function isPinned(a: Pick<Artifact, "tags">) {
  return a.tags.some((t) => pinnedTags.includes(t))
}

/** Why retention will never remove this artifact, if anything protects it. */
export function retentionProtection(
  a: Pick<Artifact, "deployedEnvIds" | "tags" | "quarantined">
) {
  if (a.deployedEnvIds.length > 0) return "Deployed"
  if (isPinned(a)) return "Pinned tag"
  if (a.quarantined) return "Held in quarantine"
  return undefined
}

export interface RetentionPreview {
  candidates: Artifact[]
  reclaimBytes: number
  byType: { type: ArtifactType; count: number; bytes: number; kept: number }[]
  protectedCount: number
}

/**
 * What a cleanup would remove under `policy`. A version goes only when it is
 * outside the newest `keepLast` of its name and older than `maxAgeDays`, and
 * nothing protects it (deployed, pinned tag, quarantine hold).
 */
export function retentionPreview(
  list: Artifact[],
  policy: RetentionPolicy
): RetentionPreview {
  const rank = new Map<string, number>()
  const byName = new Map<string, Artifact[]>()
  for (const a of list) byName.set(a.name, [...(byName.get(a.name) ?? []), a])
  for (const group of byName.values())
    [...group]
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
      .forEach((a, i) => rank.set(a.id, i))

  let protectedCount = 0
  const candidates = list.filter((a) => {
    const rule = policy[a.type]
    const eligible =
      (rank.get(a.id) ?? 0) >= rule.keepLast &&
      artifactAgeDays(a) > rule.maxAgeDays
    if (!eligible) return false
    if (retentionProtection(a)) {
      protectedCount++
      return false
    }
    return true
  })
  return {
    candidates,
    reclaimBytes: candidates.reduce((s, a) => s + a.sizeBytes, 0),
    protectedCount,
    byType: artifactTypes.map((type) => {
      const hit = candidates.filter((a) => a.type === type)
      return {
        type,
        count: hit.length,
        bytes: hit.reduce((s, a) => s + a.sizeBytes, 0),
        kept: list.filter((a) => a.type === type).length - hit.length,
      }
    }),
  }
}
