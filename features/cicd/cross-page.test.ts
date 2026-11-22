import { beforeEach, describe, expect, it } from "vitest"

import { pendingCicdApprovalCount } from "@/lib/data/cicd"

import { quarantineArtifact, releaseQuarantine } from "./artifacts/actions"
import {
  checkDeployment,
  engineNow,
  lockEnvironment,
  resetEngine,
  startRun,
  unlockEnvironment,
} from "./engine"
import { preflightChecks, preflightSummary } from "./environments/selectors"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  gateStore,
  runStore,
} from "./store"

/**
 * The pages of the module share state through the stores. These tests take
 * the path a user takes across pages: act on one page (Artifacts, Controls,
 * Environments, Pipelines) and read the result where another page reads it
 * (the promote pre-flight, the Runs list, the sidebar badge).
 */

const ENV = "env-agents-staging"

/** What the promote sheet computes for the newest support-triage image. */
function preflight(envId = ENV) {
  const env = environmentStore.get().find((e) => e.id === envId)!
  const artifact = artifactStore
    .get()
    .find(
      (a) => a.repoId === "repo-support-triage" && a.type === "Container image"
    )!
  const input = {
    env,
    artifact,
    branch: runStore.get().find((r) => r.id === artifact.runId)?.branch,
    gates: gateStore.get(),
    freezeWindows: freezeWindowStore.get(),
    at: engineNow(),
  }
  return {
    artifact,
    fails: preflightChecks(input)
      .filter((c) => c.state === "fail")
      .map((c) => c.id),
    summary: preflightSummary(preflightChecks(input)),
    blocked: checkDeployment(input),
  }
}

describe("state shared across CI/CD pages", () => {
  beforeEach(() => resetEngine())

  it("starts from a pre-flight that passes", () => {
    const start = preflight()
    expect(start.fails).toEqual([])
    expect(start.blocked).toBeUndefined()
  })

  it("shows an artifact quarantined on Artifacts as blocked in the promote pre-flight", () => {
    const { artifact } = preflight()
    expect(quarantineArtifact(artifact.id, "Suspicious base image")).toBe(true)
    const after = preflight()
    expect(after.fails.length).toBeGreaterThan(0)
    expect(after.blocked).toMatchObject({ kind: "artifact-quarantined" })
    expect(releaseQuarantine(artifact.id)).toBe(true)
    expect(preflight().blocked).toBeUndefined()
  })

  it("shows an environment lock in the pre-flight until it is unlocked", () => {
    expect(lockEnvironment(ENV, { reason: "Investigating" }).ok).toBe(true)
    const locked = preflight()
    expect(locked.fails).toContain("lock")
    expect(locked.blocked).toMatchObject({ kind: "locked" })
    expect(unlockEnvironment(ENV).ok).toBe(true)
    expect(preflight().blocked).toBeUndefined()
  })

  it("applies a freeze window created on Controls, and follows the gate's enforcement", () => {
    const now = engineNow().getTime()
    const tier = environmentStore.get().find((e) => e.id === ENV)!.tier
    freezeWindowStore.add({
      id: "frz-test",
      name: "Test freeze",
      start: new Date(now - 3_600_000).toISOString(),
      end: new Date(now + 3_600_000).toISOString(),
      envIds: [ENV],
      reason: "Cross-page test",
      createdById: "u-001",
      exceptions: [],
    })
    const enforce = (mode: "enforce" | "warn" | "off") =>
      gateStore.patch("gate-freeze-window", (g) => ({
        ...g,
        enforcement: { ...g.enforcement, [tier]: mode },
      }))

    enforce("enforce")
    const frozen = preflight()
    expect(frozen.blocked).toMatchObject({ kind: "frozen" })
    expect(frozen.fails.length).toBeGreaterThan(0)

    // Loosening the gate on Controls stops it from blocking.
    enforce("off")
    const loosened = preflight()
    expect(loosened.blocked).toBeUndefined()
    expect(loosened.fails).toEqual([])
  })

  it("puts a run started on Pipelines at the top of the Runs list", () => {
    const before = runStore.get().length
    const result = startRun("pl-support-triage-ci")
    if (!result.ok) throw new Error("run was refused")
    expect(runStore.get()).toHaveLength(before + 1)
    expect(runStore.get()[0].id).toBe(result.value.id)
    expect(["Queued", "Running"]).toContain(runStore.get()[0].status)
  })

  it("keeps the sidebar badge selector equal to what Runs counts as waiting", () => {
    const waiting = runStore
      .get()
      .filter((r) => r.status === "Waiting approval").length
    const standalone = deploymentStore
      .get()
      .filter((d) => d.status === "Waiting approval" && !d.runId).length
    expect(
      pendingCicdApprovalCount(runStore.get(), deploymentStore.get())
    ).toBe(waiting + standalone)
    // In the seed every waiting deployment belongs to a run, so the badge on
    // "Runs" equals that page's "Waiting approval" card.
    expect(standalone).toBe(0)
  })
})
