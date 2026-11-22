/**
 * CI/CD kit: the module's shared visual vocabulary. Every page under
 * `features/cicd/` builds on these so status, refs, graphs and strips look
 * and behave the same everywhere. Props in, UI out: no stores, no engine
 * calls (the only subscription is the engine clock in `LiveDuration` and
 * `TimeAgo`).
 *
 * Import from `@/features/cicd/kit`.
 */

// Status vocabulary
export {
  cicdStatusTone,
  deploymentStatusTone,
  isLiveStatus,
  jobStatusTone,
  runStatusTone,
  toneFill,
  toneIcon,
  toneStroke,
  worstJobStatus,
  type CicdStatus,
} from "./tones"
export {
  DeploymentStatusIcon,
  JobStatusIcon,
  RunStatusIcon,
  StatusIcon,
  statusGlyph,
  type StatusGlyph,
  type StatusIconProps,
} from "./status-icon"
export {
  CicdStatusBadge,
  DeploymentStatusBadge,
  DoraTierBadge,
  FailureBadge,
  JobStatusBadge,
  RunStatusBadge,
  doraTierTone,
  failureCategoryIcon,
  failureCategoryTone,
  type StatusBadgeProps,
} from "./status-badge"

// Chips and refs
export {
  BranchChip,
  EnvChip,
  JobKindIcon,
  KindBadge,
  LiveDot,
  TriggerChip,
  chipClass,
  environmentTierLabel,
  environmentTierTone,
  jobKindLabel,
  pipelineKindIcon,
  triggerIcon,
  tierLabel,
  triggerLabel,
  type BranchChipProps,
  type EnvChipProps,
  type TriggerChipProps,
} from "./chips"
export {
  CommitRef,
  MonoTag,
  type CommitRefProps,
  type MonoTagProps,
} from "./commit-ref"
export { DAY_MS, formatSeconds, shortDigest, shortSha } from "./format"
export { ProviderIcon } from "./provider-icon"
export {
  DurationText,
  LiveDuration,
  TimeAgo,
  type DurationTextProps,
} from "./duration"

// Signature visuals
export { PipelineGraph, type PipelineGraphProps } from "./pipeline-graph"
export {
  graphMetrics,
  layoutGraph,
  relatedJobs,
  stagesFromPipeline,
  stagesFromRun,
  type GraphJob,
  type GraphLayout,
  type GraphMetrics,
  type GraphStage,
} from "./graph-layout"
export {
  PipelineMiniGraph,
  StageDots,
  type PipelineMiniGraphProps,
  type StageDotsProps,
  type StageSummary,
} from "./stage-dots"
export { RunHistoryStrip, type RunHistoryStripProps } from "./run-history-strip"
export { OutcomeStrip, type OutcomeStripProps } from "./outcome-strip"
export { SegmentBar, type Segment, type SegmentBarProps } from "./segment-bar"
export { MeterRing, scoreTone, type MeterRingProps } from "./meter-ring"
export { KitMotion } from "./motion"
