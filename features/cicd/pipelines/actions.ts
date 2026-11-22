import { toast } from "sonner"

import type { Pipeline } from "@/lib/data/cicd"
import { engineNow, logCicd } from "../engine"
import { pipelineStore } from "../store"

/** Audit target for a pipeline. */
export function pipelineTarget(pipeline: Pick<Pipeline, "id" | "name">) {
  return {
    kind: "pipeline",
    id: pipeline.id,
    label: pipeline.name,
    href: `/cicd/pipelines/${pipeline.id}`,
  }
}

/** Timestamp for `updatedAt`, on the simulation clock. */
export const stamp = () => engineNow().toISOString()

/**
 * Patch a pipeline definition, bump `updatedAt` and record the edit in the
 * audit log. Every definition edit on the record goes through here.
 */
export function updatePipeline(
  pipeline: Pipeline,
  patch: Partial<Pipeline>,
  audit: { action: string; summary: string; before?: string; after?: string }
) {
  pipelineStore.patch(pipeline.id, { ...patch, updatedAt: stamp() })
  logCicd({
    action: `cicd.pipeline.${audit.action}`,
    target: pipelineTarget(pipeline),
    summary: audit.summary,
    before: audit.before,
    after: audit.after,
  })
}

/** Pause: triggers stop starting runs and manual runs are refused. */
export function pausePipeline(pipeline: Pipeline, reason: string) {
  const why = reason.trim() || "Paused by hand"
  pipelineStore.patch(pipeline.id, {
    enabled: false,
    pausedReason: why,
    updatedAt: stamp(),
  })
  logCicd({
    action: "cicd.pipeline.paused",
    target: pipelineTarget(pipeline),
    summary: `Paused ${pipeline.name}`,
    before: "enabled",
    after: "paused",
    reason: why,
  })
  toast(`${pipeline.name} paused`, {
    description: "Triggers will not start runs until it is resumed.",
  })
}

export function resumePipeline(pipeline: Pipeline) {
  pipelineStore.patch(pipeline.id, {
    enabled: true,
    pausedReason: undefined,
    updatedAt: stamp(),
  })
  logCicd({
    action: "cicd.pipeline.resumed",
    target: pipelineTarget(pipeline),
    summary: `Resumed ${pipeline.name}`,
    before: "paused",
    after: "enabled",
  })
  toast.success(`${pipeline.name} resumed`, {
    description: "Triggers start runs again.",
  })
}

/** Remove the definition. Run history stays on the Runs page. */
export function deletePipeline(pipeline: Pipeline) {
  pipelineStore.remove(pipeline.id)
  logCicd({
    action: "cicd.pipeline.deleted",
    target: { ...pipelineTarget(pipeline), href: "/cicd/pipelines" },
    summary: `Deleted ${pipeline.name}`,
  })
  toast(`${pipeline.name} deleted`, {
    description: "Its past runs stay in the run history.",
  })
}
