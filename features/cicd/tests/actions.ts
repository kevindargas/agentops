import { getUser } from "@/lib/data/users"
import type { FlakyTest } from "@/lib/data/cicd"
import { createStore } from "@/lib/store"

import { logCicd } from "../engine"
import { flakyTestStore } from "../store"

/**
 * Mutations of the flaky-test list. Each edits `flakyTestStore`, appends to
 * the audit log and reports whether anything changed, so toasts stay
 * truthful. Client-only: this module imports the engine.
 */

const target = (t: FlakyTest) => ({
  kind: "test",
  id: t.id,
  label: t.name,
  href: `/cicd/tests?test=${t.id}`,
})

const find = (id: string) => flakyTestStore.get().find((t) => t.id === id)

/** Tests marked fixed in this session, so the stat row can say so. */
export const fixedTestStore = createStore<{ fixed: FlakyTest[] }>({ fixed: [] })

export function setQuarantine(testId: string, quarantined: boolean) {
  const t = find(testId)
  if (!t || t.quarantined === quarantined) return false
  flakyTestStore.patch(t.id, { quarantined })
  logCicd({
    action: quarantined ? "cicd.test.quarantined" : "cicd.test.unquarantined",
    target: target(t),
    summary: quarantined
      ? `Quarantined flaky test ${t.name}`
      : `Returned ${t.name} to gating`,
    before: quarantined ? "Gating" : "Quarantined",
    after: quarantined ? "Quarantined" : "Gating",
  })
  return true
}

export function assignOwner(testId: string, ownerId: string) {
  const t = find(testId)
  if (!t || t.ownerId === ownerId) return false
  flakyTestStore.patch(t.id, { ownerId })
  logCicd({
    action: "cicd.test.owner_assigned",
    target: target(t),
    summary: `Assigned ${t.name} to ${getUser(ownerId)?.name ?? ownerId}`,
    before: getUser(t.ownerId)?.name ?? t.ownerId,
    after: getUser(ownerId)?.name ?? ownerId,
  })
  return true
}

/** Take the test off the flaky list; it gates again like any other test. */
export function markFixed(testId: string) {
  const t = find(testId)
  if (!t) return false
  flakyTestStore.remove(t.id)
  fixedTestStore.set((s) => ({ fixed: [...s.fixed, t] }))
  logCicd({
    action: "cicd.test.marked_fixed",
    target: { ...target(t), href: "/cicd/tests" },
    summary: `Marked flaky test ${t.name} as fixed`,
    before: `${t.flakeRatePct}% flake rate`,
    after: "Fixed",
  })
  return true
}

/** Undo of `markFixed`: put the test back where it was by flake rate. */
export function restoreFixed(testId: string) {
  const t = fixedTestStore.get().fixed.find((x) => x.id === testId)
  if (!t || find(testId)) return false
  fixedTestStore.set((s) => ({
    fixed: s.fixed.filter((x) => x.id !== testId),
  }))
  flakyTestStore.set((list) =>
    [...list, t].sort((a, b) => b.flakeRatePct - a.flakeRatePct)
  )
  logCicd({
    action: "cicd.test.fix_reverted",
    target: target(t),
    summary: `Returned ${t.name} to the flaky list`,
    before: "Fixed",
    after: `${t.flakeRatePct}% flake rate`,
  })
  return true
}
