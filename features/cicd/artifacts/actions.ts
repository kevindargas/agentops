import { NOW } from "@/lib/data/seed"
import { DAY_MS } from "../kit/format"
import { currentUser } from "@/lib/data/users"
import type { Artifact, Vulnerability } from "@/lib/data/cicd"
import { createStore } from "@/lib/store"

import { logCicd } from "../engine"
import { artifactStore } from "../store"
import {
  artifactShortName,
  defaultRetentionPolicy,
  retentionPreview,
  type RetentionPolicy,
} from "./selectors"

/**
 * Mutations of the artifact registry. Each one edits `artifactStore` (the
 * list the environments pre-flight and the engine read), appends to the audit
 * log and returns what changed so the caller's toast can say exactly that.
 * Client-only: this module imports the engine.
 */

const target = (a: Artifact) => ({
  kind: "artifact",
  id: a.id,
  label: `${artifactShortName(a.name)} ${a.version}`,
  href: `/cicd/artifacts?artifact=${a.id}`,
})

const find = (id: string) => artifactStore.get().find((a) => a.id === id)

/* -------------------------------------------------------------------------- */
/* Session-only side stores                                                    */
/* -------------------------------------------------------------------------- */

export interface RiskAcceptance {
  reason: string
  expiresAt: string
  acceptedById: string
  acceptedAt: string
}

/** Reason and expiry of accepted risks, keyed `<artifactId>:<cveId>`. */
export const riskAcceptanceStore = createStore<{
  byKey: Record<string, RiskAcceptance>
}>({ byKey: {} })

export const riskKey = (artifactId: string, cveId: string) =>
  `${artifactId}:${cveId}`

/** The registry retention policy; edited in the retention sheet. */
export const retentionStore = createStore<{ policy: RetentionPolicy }>({
  policy: defaultRetentionPolicy,
})

/* -------------------------------------------------------------------------- */
/* Tags                                                                        */
/* -------------------------------------------------------------------------- */

export const TAG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,39}$/

/**
 * Put `tag` on an artifact. A tag points at one version of a name, so it is
 * taken off whichever sibling version carried it. Returns the version it
 * moved from, if any.
 */
export function addTag(artifactId: string, tag: string) {
  const a = find(artifactId)
  if (!a || a.tags.includes(tag)) return undefined
  const previous = artifactStore
    .get()
    .find((o) => o.id !== a.id && o.name === a.name && o.tags.includes(tag))
  if (previous)
    artifactStore.patch(previous.id, (o) => ({
      ...o,
      tags: o.tags.filter((t) => t !== tag),
    }))
  artifactStore.patch(a.id, (o) => ({ ...o, tags: [...o.tags, tag] }))
  logCicd({
    action: previous ? "cicd.artifact.tag_moved" : "cicd.artifact.tag_added",
    target: target(a),
    summary: previous
      ? `Moved tag ${tag} from ${previous.version} to ${a.version}`
      : `Tagged ${a.version} as ${tag}`,
    before: previous ? `${tag} on ${previous.version}` : undefined,
    after: `${tag} on ${a.version}`,
  })
  return { movedFrom: previous?.version }
}

export function removeTag(artifactId: string, tag: string) {
  const a = find(artifactId)
  if (!a || !a.tags.includes(tag)) return false
  artifactStore.patch(a.id, (o) => ({
    ...o,
    tags: o.tags.filter((t) => t !== tag),
  }))
  logCicd({
    action: "cicd.artifact.tag_removed",
    target: target(a),
    summary: `Removed tag ${tag} from ${a.version}`,
    before: `${tag} on ${a.version}`,
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Quarantine and delete                                                       */
/* -------------------------------------------------------------------------- */

export function quarantineArtifact(artifactId: string, reason: string) {
  const a = find(artifactId)
  if (!a || a.quarantined) return false
  artifactStore.patch(a.id, { quarantined: true, quarantineReason: reason })
  logCicd({
    action: "cicd.artifact.quarantined",
    target: target(a),
    summary: `Quarantined ${artifactShortName(a.name)} ${a.version}`,
    before: "Deployable",
    after: "Quarantined",
    reason,
  })
  return true
}

export function releaseQuarantine(artifactId: string) {
  const a = find(artifactId)
  if (!a || !a.quarantined) return false
  artifactStore.patch(a.id, { quarantined: false, quarantineReason: undefined })
  logCicd({
    action: "cicd.artifact.quarantine_released",
    target: target(a),
    summary: `Released ${artifactShortName(a.name)} ${a.version} from quarantine`,
    before: "Quarantined",
    after: "Deployable",
  })
  return true
}

/** Refuses a deployed artifact; the caller disables the control with the reason. */
export function deleteArtifact(artifactId: string) {
  const a = find(artifactId)
  if (!a || a.deployedEnvIds.length > 0) return false
  artifactStore.remove(a.id)
  logCicd({
    action: "cicd.artifact.deleted",
    target: { ...target(a), href: "/cicd/artifacts" },
    summary: `Deleted ${artifactShortName(a.name)} ${a.version} from the registry`,
    before: a.digest,
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Vulnerabilities                                                             */
/* -------------------------------------------------------------------------- */

function setFinding(
  artifactId: string,
  cveId: string,
  status: Vulnerability["status"]
) {
  artifactStore.patch(artifactId, (a) => ({
    ...a,
    vulnerabilities: a.vulnerabilities.map((v) =>
      v.id === cveId ? { ...v, status } : v
    ),
  }))
}

export function acceptRisk(
  artifactId: string,
  cveId: string,
  input: { reason: string; days: number }
) {
  const a = find(artifactId)
  const v = a?.vulnerabilities.find((x) => x.id === cveId)
  if (!a || !v || v.status !== "Open") return undefined
  const acceptance: RiskAcceptance = {
    reason: input.reason,
    expiresAt: new Date(NOW.getTime() + input.days * DAY_MS).toISOString(),
    acceptedById: currentUser.id,
    acceptedAt: NOW.toISOString(),
  }
  setFinding(a.id, cveId, "Accepted risk")
  riskAcceptanceStore.set((s) => ({
    byKey: { ...s.byKey, [riskKey(a.id, cveId)]: acceptance },
  }))
  logCicd({
    action: "cicd.vulnerability.risk_accepted",
    target: target(a),
    summary: `Accepted the risk of ${cveId} (${v.severity}) in ${v.package} for ${input.days} days`,
    before: "Open",
    after: `Accepted risk until ${acceptance.expiresAt.slice(0, 10)}`,
    reason: input.reason,
  })
  return acceptance
}

export function reopenFinding(artifactId: string, cveId: string) {
  const a = find(artifactId)
  const v = a?.vulnerabilities.find((x) => x.id === cveId)
  if (!a || !v || v.status === "Open") return false
  setFinding(a.id, cveId, "Open")
  riskAcceptanceStore.set((s) => {
    const byKey = { ...s.byKey }
    delete byKey[riskKey(a.id, cveId)]
    return { byKey }
  })
  logCicd({
    action: "cicd.vulnerability.reopened",
    target: target(a),
    summary: `Reopened ${cveId} (${v.severity}) in ${v.package}`,
    before: v.status,
    after: "Open",
  })
  return true
}

/* -------------------------------------------------------------------------- */
/* Retention                                                                   */
/* -------------------------------------------------------------------------- */

const describePolicy = (p: RetentionPolicy) =>
  Object.entries(p)
    .map(([type, r]) => `${type}: newest ${r.keepLast}, ${r.maxAgeDays}d`)
    .join("; ")

export function saveRetentionPolicy(policy: RetentionPolicy) {
  const before = retentionStore.get().policy
  retentionStore.set({ policy })
  logCicd({
    action: "cicd.registry.retention_updated",
    target: {
      kind: "registry",
      id: "artifact-registry",
      label: "Artifact registry retention",
      href: "/cicd/artifacts?panel=retention",
    },
    summary: "Updated the artifact retention policy",
    before: describePolicy(before),
    after: describePolicy(policy),
  })
}

/** Remove everything the saved policy marks for cleanup. */
export function runRetentionCleanup() {
  const { candidates, reclaimBytes } = retentionPreview(
    artifactStore.get(),
    retentionStore.get().policy
  )
  if (candidates.length === 0) return { removed: 0, reclaimBytes: 0 }
  const ids = new Set(candidates.map((a) => a.id))
  artifactStore.set((list) => list.filter((a) => !ids.has(a.id)))
  logCicd({
    action: "cicd.registry.cleanup",
    target: {
      kind: "registry",
      id: "artifact-registry",
      label: "Artifact registry retention",
      href: "/cicd/artifacts?panel=retention",
    },
    summary: `Retention cleanup removed ${candidates.length} artifacts`,
    after: `${candidates.length} removed, ${reclaimBytes} bytes reclaimed`,
  })
  return { removed: candidates.length, reclaimBytes }
}
