"use client"

import Link from "next/link"
import { cn } from "cn"
import { ExternalLinkIcon, GitPullRequestIcon } from "lucide-react"

import { RecordSection } from "@/components/record/record-section"
import { DetailList } from "@/components/shared/detail-list"
import { UserChip } from "@/components/shared/user-chip"
import { type PipelineRun } from "@/lib/data/cicd"

import {
  BranchChip,
  MonoTag,
  ProviderIcon,
  TimeAgo,
  TriggerChip,
  shortSha,
} from "../../kit"
import { repoStore, runStore } from "../../store"
import { changedFiles, type ChangedFile } from "../selectors"

const statusMark: Record<
  ChangedFile["status"],
  { letter: string; cls: string }
> = {
  added: { letter: "A", cls: "bg-success/15 text-success-text" },
  modified: { letter: "M", cls: "bg-info/10 text-info-text" },
  deleted: { letter: "D", cls: "bg-destructive/10 text-danger-text" },
}

/** Five-cell add/delete bar, the familiar diffstat shorthand. */
function DiffBar({ file }: { file: ChangedFile }) {
  const total = file.additions + file.deletions
  const green = total ? Math.round((file.additions / total) * 5) : 0
  return (
    <span aria-hidden className="inline-flex gap-px">
      {Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "size-2 rounded-[2px]",
            !total ? "bg-muted" : i < green ? "bg-success" : "bg-destructive"
          )}
        />
      ))}
    </span>
  )
}

/** The commit a run built: who, what, which ref, and the files it touched. */
export function ChangesTab({ run }: { run: PipelineRun }) {
  const repo = repoStore.use().find((r) => r.id === run.repoId)
  const runs = runStore.use()
  const files = changedFiles(run, repo)
  const additions = files.reduce((s, f) => s + f.additions, 0)
  const deletions = files.reduce((s, f) => s + f.deletions, 0)
  const previous = runs
    .filter(
      (r) =>
        r.pipelineId === run.pipelineId &&
        r.branch === run.branch &&
        r.queuedAt < run.queuedAt &&
        r.commit.sha !== run.commit.sha
    )
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))[0]
  const [subject, ...body] = run.commit.message.split("\n")

  return (
    <div className="flex flex-col gap-6">
      <RecordSection title="Commit">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-base font-medium text-pretty">{subject}</p>
            {body.length > 0 && (
              <p className="text-sm whitespace-pre-line text-muted-foreground">
                {body.join("\n").trim()}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-1 text-xs text-muted-foreground">
              <UserChip userId={run.commit.authorId} size="xs" />
              <span>committed</span>
              <TimeAgo iso={run.queuedAt} />
              <MonoTag
                value={shortSha(run.commit.sha)}
                copyValue={run.commit.sha}
                copyable
              />
            </div>
          </div>

          <DetailList
            columns={2}
            items={[
              {
                label: "Repository",
                value: repo ? (
                  <a
                    href={repo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-w-0 items-center gap-1.5 font-mono text-xs"
                  >
                    <ProviderIcon provider={repo.provider} />
                    <span className="truncate">{repo.fullName}</span>
                    <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground" />
                  </a>
                ) : (
                  run.repoId
                ),
              },
              {
                label: "Ref",
                value: (
                  <BranchChip
                    branch={run.trigger.tag ?? run.branch}
                    tag={Boolean(run.trigger.tag)}
                    className="max-w-full"
                  />
                ),
              },
              {
                label: "Full sha",
                value: run.commit.sha,
                mono: true,
                copyable: true,
              },
              {
                label: "Trigger",
                value: (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <TriggerChip kind={run.trigger.kind} />
                    {run.trigger.upstreamRunId && (
                      <Link
                        href={`/cicd/runs/${run.trigger.upstreamRunId}`}
                        className="font-mono text-xs"
                      >
                        {run.trigger.upstreamRunId}
                      </Link>
                    )}
                  </span>
                ),
              },
              ...(run.pullRequest
                ? [
                    {
                      label: "Pull request",
                      wide: true,
                      value: (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <GitPullRequestIcon className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="font-mono text-xs text-muted-foreground">
                            #{run.pullRequest.number}
                          </span>
                          <span className="truncate">
                            {run.pullRequest.title}
                          </span>
                        </span>
                      ),
                    },
                  ]
                : []),
              ...(previous
                ? [
                    {
                      label: "Previous build of this ref",
                      wide: true,
                      value: (
                        <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <Link
                            href={`/cicd/runs/${previous.id}?tab=changes`}
                            className="font-mono text-xs"
                          >
                            #{previous.number}
                          </Link>
                          <MonoTag value={shortSha(previous.commit.sha)} />
                          <span className="truncate text-muted-foreground">
                            {previous.commit.message}
                          </span>
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </RecordSection>

      <RecordSection
        title="Files changed"
        count={files.length}
        action={
          <span className="font-mono text-xs tabular-nums">
            <span className="text-success-text">+{additions}</span>{" "}
            <span className="text-danger-text">−{deletions}</span>
          </span>
        }
      >
        <ul className="-my-1.5 flex flex-col divide-y divide-border/70">
          {files.map((f) => {
            const slash = f.path.lastIndexOf("/")
            const dir = slash >= 0 ? f.path.slice(0, slash + 1) : ""
            const name = f.path.slice(slash + 1)
            const failing = run.tests?.failedTests.some(
              (t) => t.file === f.path
            )
            return (
              <li key={f.path} className="flex items-center gap-3 py-2">
                <span
                  className={cn(
                    "inline-flex size-5 shrink-0 items-center justify-center rounded-sm font-mono text-2xs font-semibold",
                    statusMark[f.status].cls
                  )}
                  title={f.status}
                >
                  {statusMark[f.status].letter}
                </span>
                <span
                  className="min-w-0 flex-1 truncate font-mono text-xs"
                  title={f.path}
                >
                  <span className="text-muted-foreground">{dir}</span>
                  <span className="font-medium text-foreground">{name}</span>
                </span>
                {failing && (
                  <span className="hidden shrink-0 rounded-sm bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-danger-text sm:inline">
                    failing test
                  </span>
                )}
                <span className="w-20 shrink-0 text-right font-mono text-2xs tabular-nums">
                  <span className="text-success-text">+{f.additions}</span>{" "}
                  <span className="text-danger-text">−{f.deletions}</span>
                </span>
                <DiffBar file={f} />
              </li>
            )
          })}
        </ul>
      </RecordSection>
    </div>
  )
}
