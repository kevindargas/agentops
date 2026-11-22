import * as React from "react"

import {
  artifacts,
  cicdDeployments,
  cicdEnvironments,
  cicdFreezeWindows,
  cicdSecrets,
  flakyTests,
  pipelineRuns,
  pipelines,
  policyGates,
  repositories,
  runnerPools,
  runners,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type CicdSecret,
  type FlakyTest,
  type Pipeline,
  type PipelineRun,
  type PolicyGate,
  type Repository,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"
import { createListStore } from "@/lib/store"

/**
 * Client state for the CI/CD module. One module-scoped list store per entity,
 * seeded from `lib/data/cicd`; every page, stat card and sheet reads the same
 * lists, so starting a run on Pipelines shows up on Runs, Runners, Overview
 * and the environment it deploys to. Nothing is persisted: a reload returns
 * to the seed.
 *
 * Reading: `runStore.use()` in a component, `runStore.get()` in a handler.
 * Writing: prefer the functions in `./engine` (they keep runs, runners,
 * deployments, environments and the audit log consistent). Plain edits that
 * have no side effects (rename a pipeline, toggle a gate, quarantine a flaky
 * test, rotate a secret) go through `patch` / `add` / `remove` directly, then
 * `logCicd(...)` from `./engine`.
 *
 * The four stores the simulation writes to (runs, deployments, environments,
 * runners) start the engine the first time a component subscribes, so seeded
 * Running runs progress as soon as a page shows them.
 */

type ListStore<T> = ReturnType<typeof createListStore<T>>

let engineRequested = false

/** Load and start the simulation once, on the client only. */
function requestEngine() {
  if (engineRequested || typeof window === "undefined") return
  engineRequested = true
  void import("./engine").then((m) => m.startEngine())
}

/** Same API as `createListStore`, plus an engine start on first subscription. */
function createLiveStore<T>(
  seed: readonly T[],
  getId: (row: T) => string
): ListStore<T> {
  const base = createListStore<T>(seed, getId)
  const initial = base.get()
  const subscribe: ListStore<T>["subscribe"] = (listener) => {
    requestEngine()
    return base.subscribe(listener)
  }
  return {
    ...base,
    subscribe,
    use: () => React.useSyncExternalStore(subscribe, base.get, () => initial),
  }
}

export const repoStore = createListStore<Repository>(repositories, (r) => r.id)
export const pipelineStore = createListStore<Pipeline>(pipelines, (p) => p.id)

/** Newest first. Written by the engine. */
export const runStore = createLiveStore<PipelineRun>(pipelineRuns, (r) => r.id)
/** Newest first. Written by the engine. */
export const deploymentStore = createLiveStore<CicdDeployment>(
  cicdDeployments,
  (d) => d.id
)
/** Lane order. `currentDeploymentId` and `lock` are written by the engine. */
export const environmentStore = createLiveStore<CicdEnvironment>(
  cicdEnvironments,
  (e) => e.id
)
/** Status and current job are written by the engine. */
export const runnerStore = createLiveStore<Runner>(runners, (r) => r.id)

/** Newest first. The engine adds what in-session runs publish. */
export const artifactStore = createListStore<Artifact>(artifacts, (a) => a.id)
export const runnerPoolStore = createListStore<RunnerPool>(
  runnerPools,
  (p) => p.id
)
export const flakyTestStore = createListStore<FlakyTest>(
  flakyTests,
  (t) => t.id
)
export const gateStore = createListStore<PolicyGate>(policyGates, (g) => g.id)
export const secretStore = createListStore<CicdSecret>(cicdSecrets, (s) => s.id)
export const freezeWindowStore = createListStore<CicdFreezeWindow>(
  cicdFreezeWindows,
  (f) => f.id
)

/** Every CI/CD store, for `resetCicdStores()` and tests. */
export const cicdStores = {
  repos: repoStore,
  pipelines: pipelineStore,
  runs: runStore,
  deployments: deploymentStore,
  environments: environmentStore,
  runners: runnerStore,
  artifacts: artifactStore,
  runnerPools: runnerPoolStore,
  flakyTests: flakyTestStore,
  gates: gateStore,
  secrets: secretStore,
  freezeWindows: freezeWindowStore,
}

/** Return every CI/CD list to its seed. */
export function resetCicdStores() {
  for (const store of Object.values(cicdStores)) store.reset()
}

/** One record of a store by id, re-rendering when it changes. */
export function useRun(id: string | undefined) {
  return runStore.use().find((r) => r.id === id)
}
export function usePipeline(id: string | undefined) {
  return pipelineStore.use().find((p) => p.id === id)
}
export function useEnvironment(id: string | undefined) {
  return environmentStore.use().find((e) => e.id === id)
}
export function useArtifact(id: string | undefined) {
  return artifactStore.use().find((a) => a.id === id)
}
export function useDeployment(id: string | undefined) {
  return deploymentStore.use().find((d) => d.id === id)
}
