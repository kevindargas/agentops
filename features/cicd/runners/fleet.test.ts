import { beforeEach, describe, expect, it, vi } from "vitest"

import { runnerPools } from "@/lib/data/cicd"

import { engineConfig, resetEngine, tickEngine } from "../engine"
import {
  resetCicdStores,
  runStore,
  runnerPoolStore,
  runnerStore,
} from "../store"
import {
  PROVISION_MS,
  displayStatus,
  drainRunner,
  estimateScaling,
  fleetMetaStore,
  isOutdated,
  pauseRunner,
  registerRunner,
  removeRunner,
  resumeRunner,
  saveScaling,
  updateRunner,
} from "./fleet"

const runner = (id: string) => runnerStore.get().find((r) => r.id === id)

beforeEach(() => {
  engineConfig.autoStart = false
  resetEngine()
  resetCicdStores()
  fleetMetaStore.set({ paused: [] })
})

describe("runner actions", () => {
  it("drains a busy runner: it keeps its job, then goes offline", async () => {
    const busy = runnerStore.get().find((r) => r.status === "Busy")!
    expect(drainRunner(busy.id).ok).toBe(true)
    expect(runner(busy.id)?.status).toBe("Draining")
    expect(runner(busy.id)?.currentRunId).toBe(busy.currentRunId)

    tickEngine(400)
    await Promise.resolve()
    expect(runner(busy.id)?.status).toBe("Offline")
    expect(runner(busy.id)?.currentRunId).toBeUndefined()
  })

  it("takes an idle runner offline at once when drained", () => {
    const idle = runnerStore.get().find((r) => r.status === "Idle")!
    expect(drainRunner(idle.id).ok).toBe(true)
    expect(runner(idle.id)?.status).toBe("Offline")
  })

  it("pauses only idle runners and resumes them to idle", () => {
    const busy = runnerStore.get().find((r) => r.status === "Busy")!
    expect(pauseRunner(busy.id).ok).toBe(false)
    expect(runner(busy.id)?.status).toBe("Busy")

    const idle = runnerStore.get().find((r) => r.status === "Idle")!
    expect(pauseRunner(idle.id).ok).toBe(true)
    expect(displayStatus(runner(idle.id)!, fleetMetaStore.get().paused)).toBe(
      "Paused"
    )
    expect(resumeRunner(idle.id).ok).toBe(true)
    expect(runner(idle.id)?.status).toBe("Idle")
    expect(fleetMetaStore.get().paused).toEqual([])
  })

  it("refuses to remove a runner with a job unless forced, then cancels the run", () => {
    const busy = runnerStore.get().find((r) => r.status === "Busy")!
    const runId = busy.currentRunId!
    expect(removeRunner(busy.id).ok).toBe(false)
    expect(runner(busy.id)).toBeDefined()

    const forced = removeRunner(busy.id, true)
    expect(forced.ok).toBe(true)
    expect(forced.description).toContain(runId)
    expect(runner(busy.id)).toBeUndefined()
    expect(runStore.get().find((r) => r.id === runId)?.status).toBe("Canceled")
  })

  it("registers a provisioning runner that comes online", () => {
    vi.useFakeTimers()
    const before = runnerStore.get().length
    const result = registerRunner("pool-hosted-arm")
    expect(result.ok).toBe(true)
    expect(runnerStore.get()).toHaveLength(before + 1)
    expect(runner(result.runnerId!)?.status).toBe("Provisioning")
    vi.advanceTimersByTime(PROVISION_MS + 10)
    expect(runner(result.runnerId!)?.status).toBe("Idle")
    vi.useRealTimers()
  })

  it("updates an outdated agent only between jobs", () => {
    const old = runnerStore.get().find((r) => isOutdated(r.version))!
    expect(updateRunner(old.id).ok).toBe(true)
    expect(isOutdated(runner(old.id)!.version)).toBe(false)
    expect(updateRunner(old.id).ok).toBe(false)
  })
})

describe("autoscaling", () => {
  const pool = runnerPools.find((p) => p.id === "pool-k8s-build")!

  it("trades wait time against cost as the ceiling moves", () => {
    const tight = estimateScaling(pool, { ...pool.autoscale!, max: 3 })
    const roomy = estimateScaling(pool, { ...pool.autoscale!, max: 16 })
    expect(tight.avgWaitSec).toBeGreaterThan(roomy.avgWaitSec)
    expect(tight.dailyCost).toBeLessThan(roomy.dailyCost)
    expect(tight.saturatedHours).toBeGreaterThan(0)
    expect(roomy.saturatedHours).toBe(0)
  })

  it("charges for warm runners and for a long idle timeout", () => {
    const base = estimateScaling(pool, pool.autoscale!)
    const warm = estimateScaling(pool, { ...pool.autoscale!, min: 6 })
    const sticky = estimateScaling(pool, {
      ...pool.autoscale!,
      idleTimeoutMin: 60,
    })
    expect(warm.dailyCost).toBeGreaterThan(base.dailyCost)
    expect(sticky.dailyCost).toBeGreaterThan(base.dailyCost)
  })

  it("saves the config to the pool store", () => {
    const next = { min: 1, max: 9, scaleUpQueueDepth: 2, idleTimeoutMin: 5 }
    expect(saveScaling(pool.id, next).ok).toBe(true)
    expect(
      runnerPoolStore.get().find((p) => p.id === pool.id)?.autoscale
    ).toEqual(next)
  })
})
