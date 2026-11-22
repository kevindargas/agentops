"use client"

import * as React from "react"
import { PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import { pipelineKindIcon } from "../kit"
import { pipelineStore, repoStore } from "../store"
import { RunPipelineDialog } from "./run-pipeline-dialog"

/**
 * "Run pipeline" for a page header that is not about one pipeline: pick the
 * pipeline from a menu, then the same dispatch dialog the Pipelines list
 * uses opens for it (branch, version, variables, what will run).
 */
export function RunPipelineMenu({
  variant = "default",
}: {
  variant?: "default" | "outline"
}) {
  const pipelines = pipelineStore.use()
  const repos = repoStore.use()
  const [pipelineId, setPipelineId] = React.useState<string | null>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant={variant} />}>
          <PlayIcon /> Run pipeline
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-80 w-72 overflow-y-auto"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>Choose a pipeline</DropdownMenuLabel>
            {pipelines.map((p) => {
              const Icon = pipelineKindIcon(p.kind)
              const repo = repos.find((r) => r.id === p.repoId)
              return (
                <DropdownMenuItem
                  key={p.id}
                  disabled={!p.enabled}
                  onClick={() => setPipelineId(p.id)}
                >
                  <Icon />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {p.enabled ? (repo?.defaultBranch ?? "main") : "Paused"}
                  </span>
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <RunPipelineDialog
        pipelineId={pipelineId}
        onClose={() => setPipelineId(null)}
      />
    </>
  )
}
