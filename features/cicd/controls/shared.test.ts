import { describe, expect, it } from "vitest"

import { pipelines, repositories } from "@/lib/data/cicd"

import {
  availableChecks,
  isControlsTab,
  isLoosening,
  nextId,
  protectionLevel,
} from "./shared"

const strict = repositories.find(
  (r) => r.id === "repo-support-triage"
)!.branchProtection

describe("controls helpers", () => {
  it("only calls a move towards off a loosening", () => {
    expect(isLoosening("enforce", "warn")).toBe(true)
    expect(isLoosening("warn", "off")).toBe(true)
    expect(isLoosening("off", "warn")).toBe(false)
    expect(isLoosening("warn", "enforce")).toBe(false)
    expect(isLoosening("warn", "warn")).toBe(false)
  })

  it("grades branch protection", () => {
    expect(protectionLevel(strict)).toBe("Protected")
    expect(protectionLevel({ ...strict, signedCommits: false })).toBe(
      "Partially protected"
    )
    expect(
      protectionLevel({ ...strict, requiredReviews: 0, requiredChecks: [] })
    ).toBe("Unprotected")
    expect(protectionLevel({ ...strict, allowForcePush: true })).toBe(
      "Unprotected"
    )
  })

  it("offers a repository's CI jobs as status checks, and covers the seed", () => {
    for (const repo of repositories) {
      const names = availableChecks(repo.id, pipelines).map((c) => c.name)
      expect(new Set(names).size).toBe(names.length)
      for (const check of repo.branchProtection.requiredChecks)
        expect(names, `${repo.id}: ${check}`).toContain(check)
    }
  })

  it("validates tabs and allocates ids", () => {
    expect(isControlsTab("freezes")).toBe(true)
    expect(isControlsTab("nope")).toBe(false)
    expect(isControlsTab(null)).toBe(false)
    expect(nextId("exm-", ["exm-001", "exm-007", "fex-020"])).toBe("exm-008")
  })
})
