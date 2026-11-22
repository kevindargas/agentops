import type { Pipeline, PipelineTrigger } from "@/lib/data/cicd"
import { createStore } from "@/lib/store"

/**
 * Pipeline settings the shared `Pipeline` model does not carry: a run-level
 * timeout, notification routing, pull request options and the triggers that
 * are switched off (kept so switching one back on restores its filters).
 * Client state only, keyed by pipeline id; a reload returns to the defaults.
 */
export interface PipelineExtras {
  /** Whole-run timeout in minutes. */
  maxDurationMin: number
  notifications: {
    channel: string
    onFailure: boolean
    onRecovery: boolean
    onSuccess: boolean
    onApproval: boolean
  }
  pullRequest: {
    skipDrafts: boolean
    forksNeedApproval: boolean
  }
  /** Triggers switched off on the Triggers tab, with their settings. */
  pausedTriggers: PipelineTrigger[]
}

const store = createStore<{ byId: Record<string, PipelineExtras> }>({
  byId: {},
})

export function defaultPipelineExtras(pipeline: Pipeline): PipelineExtras {
  const deploys = pipeline.kind === "CD" || pipeline.kind === "Release"
  return {
    maxDurationMin: deploys ? 120 : 60,
    notifications: {
      channel: `#ci-${pipeline.repoId.replace(/^repo-/, "")}`,
      onFailure: true,
      onRecovery: true,
      onSuccess: false,
      onApproval: deploys,
    },
    pullRequest: { skipDrafts: true, forksNeedApproval: true },
    pausedTriggers: [],
  }
}

export function usePipelineExtras(pipeline: Pipeline): PipelineExtras {
  return store.use().byId[pipeline.id] ?? defaultPipelineExtras(pipeline)
}

export function getPipelineExtras(pipeline: Pipeline): PipelineExtras {
  return store.get().byId[pipeline.id] ?? defaultPipelineExtras(pipeline)
}

export function patchPipelineExtras(
  pipeline: Pipeline,
  patch: Partial<PipelineExtras>
) {
  store.set((s) => ({
    byId: {
      ...s.byId,
      [pipeline.id]: { ...getPipelineExtras(pipeline), ...patch },
    },
  }))
}
