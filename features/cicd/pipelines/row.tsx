"use client"

import * as React from "react"
import Link from "next/link"
import {
  ExternalLinkIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PlayIcon,
  Settings2Icon,
  StepForwardIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type {
  Pipeline,
  PipelineRun,
  PipelineStats,
  Repository,
} from "@/lib/data/cicd"
import { resumePipeline } from "./actions"

/** One pipeline with everything the list derives for it. */
export interface PipelineRow {
  pipeline: Pipeline
  repo: Repository | undefined
  stats: PipelineStats
  /** Runs of this pipeline, newest first. */
  runs: PipelineRun[]
}

export interface PipelineListActions {
  run: (pipelineId: string) => void
  pause: (pipelineId: string) => void
}

export const PipelineActionsContext = React.createContext<PipelineListActions>({
  run: () => {},
  pause: () => {},
})

/** Run (or Resume when paused) plus the overflow menu. */
export function PipelineRowActions({
  row,
  compact = false,
}: {
  row: PipelineRow
  /** Icon-only primary action, for table rows. */
  compact?: boolean
}) {
  const actions = React.useContext(PipelineActionsContext)
  const { pipeline } = row
  return (
    <div className="flex items-center justify-end gap-1">
      {pipeline.enabled ? (
        <Button
          variant="outline"
          size={compact ? "icon-sm" : "sm"}
          onClick={() => actions.run(pipeline.id)}
          aria-label={`Run ${pipeline.name}`}
          title={compact ? "Run pipeline" : undefined}
        >
          <PlayIcon /> {!compact && "Run"}
        </Button>
      ) : (
        <Button
          variant="outline"
          size={compact ? "icon-sm" : "sm"}
          onClick={() => resumePipeline(pipeline)}
          aria-label={`Resume ${pipeline.name}`}
          title={compact ? "Resume pipeline" : undefined}
        >
          <StepForwardIcon /> {!compact && "Resume"}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More actions for ${pipeline.name}`}
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            render={<Link href={`/cicd/pipelines/${pipeline.id}`} />}
          >
            <ExternalLinkIcon /> Open pipeline
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link href={`/cicd/pipelines/${pipeline.id}?tab=runs`} />}
          >
            <HistoryIcon /> Run history
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<Link href={`/cicd/pipelines/${pipeline.id}?tab=config`} />}
          >
            <Settings2Icon /> Configuration
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {pipeline.enabled ? (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => actions.pause(pipeline.id)}
            >
              <PauseIcon /> Pause
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => resumePipeline(pipeline)}>
              <PlayIcon /> Resume
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
