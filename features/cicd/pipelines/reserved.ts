/**
 * Record slots for pipelines created in a session. The pipeline record route
 * is statically generated, so a pipeline created from the "New pipeline" flow
 * takes the next free reserved id; the page for it resolves the definition
 * from the client store. Plain module: imported by the server route and the
 * client views.
 */
export const RESERVED_PIPELINE_SLOTS = 8

export function reservedPipelineIds() {
  return Array.from(
    { length: RESERVED_PIPELINE_SLOTS },
    (_, i) => `pl-new-${String(i + 1).padStart(2, "0")}`
  )
}

/** Next free reserved id, or undefined when every slot is taken. */
export function nextPipelineId(existingIds: string[]) {
  return reservedPipelineIds().find((id) => !existingIds.includes(id))
}

export const pipelineTabs = [
  "overview",
  "runs",
  "config",
  "triggers",
  "variables",
  "settings",
] as const
export type PipelineTab = (typeof pipelineTabs)[number]
