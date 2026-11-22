"use client"

import Link from "next/link"
import { cn } from "cn"
import { DownloadIcon, KeyRoundIcon } from "lucide-react"
import { toast } from "sonner"

import { RecordSection } from "@/components/record/record-section"
import { CopyButton } from "@/components/shared/copy-button"
import { DetailList } from "@/components/shared/detail-list"
import { Button } from "@/components/ui/button"
import {
  describeTrigger,
  pipelineYaml,
  runJobs,
  type Pipeline,
  type PipelineRun,
} from "@/lib/data/cicd"

import { MonoTag, shortSha } from "../../kit"
import { pipelineStore } from "../../store"

interface VariableRow {
  key: string
  value: string
  secretId?: string
  source: "Pipeline" | "Run override" | "Run"
}

function variableRows(pipeline: Pipeline, run: PipelineRun): VariableRow[] {
  const rows: VariableRow[] = pipeline.variables.map((v) => ({
    key: v.key,
    value: run.variables[v.key] ?? v.value,
    secretId: v.secretId,
    source: v.key in run.variables ? "Run override" : "Pipeline",
  }))
  for (const [key, value] of Object.entries(run.variables))
    if (!rows.some((r) => r.key === key))
      rows.push({ key, value, source: "Run" })
  return rows
}

/** One YAML line with the key, value and comment parts toned apart. */
function YamlLine({ text }: { text: string }) {
  if (text.trimStart().startsWith("#"))
    return <span className="text-muted-foreground italic">{text}</span>
  const m = /^(\s*(?:- )?)([\w.-]+)(:)(.*)$/.exec(text)
  if (!m) return <span className="text-foreground/85">{text}</span>
  return (
    <>
      {m[1]}
      <span className="font-medium text-info-text">{m[2]}</span>
      <span className="text-muted-foreground">{m[3]}</span>
      <span className="text-foreground/85">{m[4]}</span>
    </>
  )
}

/** The configuration a run executed with: variables, settings and the definition. */
export function ConfigTab({
  run,
  pipeline,
}: {
  run: PipelineRun
  pipeline: Pipeline
}) {
  const pipelines = pipelineStore.use()
  const yaml = pipelineYaml(pipeline, pipelines)
  const lines = yaml.split("\n")
  const variables = variableRows(pipeline, run)
  const labels = [...new Set(runJobs(run).map((j) => j.runnerLabel))]
  const changedSince = pipeline.updatedAt > run.queuedAt

  function download() {
    const file = pipeline.file.split("/").pop() ?? `${pipeline.id}.yml`
    const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = file
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast.success(`Downloaded ${file}`, {
      description: `${lines.length} lines, the definition of ${pipeline.name}.`,
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <RecordSection
          title="Variables"
          count={variables.length}
          description="Values the jobs saw. Secrets are injected at run time and never printed."
        >
          {variables.length ? (
            <div className="-mx-(--card-spacing) overflow-x-auto">
              <table className="w-full min-w-[26rem] text-sm">
                <thead>
                  <tr className="border-y bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                    <th className="h-8 px-(--card-spacing) font-medium">Key</th>
                    <th className="h-8 px-3 font-medium">Value</th>
                    <th className="h-8 px-(--card-spacing) text-right font-medium">
                      Source
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {variables.map((v) => (
                    <tr key={v.key}>
                      <td className="px-(--card-spacing) py-2 font-mono text-xs font-medium">
                        {v.key}
                      </td>
                      <td className="max-w-56 px-3 py-2 font-mono text-xs">
                        {v.secretId ? (
                          <Link
                            href={`/cicd/controls?tab=secrets&secret=${v.secretId}`}
                            className="inline-flex items-center gap-1.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            title={`Masked. Open ${v.secretId}`}
                          >
                            <KeyRoundIcon className="size-3 shrink-0" />
                            <span
                              aria-label="masked"
                              className="tracking-widest"
                            >
                              ••••••••
                            </span>
                          </Link>
                        ) : (
                          <span className="block truncate" title={v.value}>
                            {v.value}
                          </span>
                        )}
                      </td>
                      <td className="px-(--card-spacing) py-2 text-right text-xs whitespace-nowrap">
                        <span
                          className={cn(
                            v.source === "Pipeline"
                              ? "text-muted-foreground"
                              : "font-medium text-info-text"
                          )}
                        >
                          {v.secretId ? "Secret" : v.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This pipeline defines no variables and the run passed none.
            </p>
          )}
        </RecordSection>

        <RecordSection title="Execution settings">
          <DetailList
            variant="rows"
            dense
            items={[
              { label: "Definition", value: pipeline.file, mono: true },
              {
                label: "At commit",
                value: <MonoTag value={shortSha(run.commit.sha)} />,
              },
              {
                label: "Triggers",
                value: (
                  <span className="text-pretty">
                    {pipeline.triggers
                      .map((t) => describeTrigger(t, pipelines))
                      .join(" · ")}
                  </span>
                ),
              },
              {
                label: "Concurrency",
                value: (
                  <span>
                    <span className="font-mono text-xs">
                      {pipeline.concurrency.group}
                    </span>
                    <span className="text-muted-foreground">
                      {" "}
                      ·{" "}
                      {pipeline.concurrency.policy === "cancel"
                        ? "newer runs cancel older ones"
                        : pipeline.concurrency.policy === "queue"
                          ? "runs wait in line"
                          : "runs in parallel"}
                      , limit {pipeline.concurrency.limit}
                    </span>
                  </span>
                ),
              },
              {
                label: "Runs on",
                value: (
                  <span className="flex flex-wrap gap-1">
                    {labels.map((l) => (
                      <MonoTag key={l} value={l} />
                    ))}
                  </span>
                ),
              },
              ...(pipeline.cache
                ? [
                    {
                      label: "Cache key",
                      value: pipeline.cache.key,
                      mono: true,
                    },
                  ]
                : []),
              {
                label: "Retention",
                value: `Logs ${pipeline.retention.logsDays} days · artifacts ${pipeline.retention.artifactsDays} days`,
              },
            ]}
          />
        </RecordSection>
      </div>

      <RecordSection
        title="Pipeline definition"
        description={
          changedSince ? (
            <>
              The pipeline was edited after this run started;{" "}
              <Link
                href={`/cicd/pipelines/${pipeline.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                the current definition
              </Link>{" "}
              is shown.
            </>
          ) : (
            <>
              <span className="font-mono text-xs">{pipeline.file}</span> as this
              run executed it.
            </>
          )
        }
        action={
          <span className="flex items-center gap-1">
            <CopyButton value={yaml} label="Copy YAML" size="icon-sm" />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Download YAML"
              title="Download YAML"
              className="text-muted-foreground hover:text-foreground"
              onClick={download}
            >
              <DownloadIcon />
            </Button>
          </span>
        }
      >
        <div
          role="region"
          aria-label={`${pipeline.file} source`}
          className="max-h-[32rem] overflow-auto rounded-lg border bg-muted/20 py-2 font-mono text-xs leading-5"
        >
          <ol className="w-max min-w-full">
            {lines.map((text, i) => (
              <li key={i} className="flex pr-4">
                <span
                  aria-hidden
                  className="w-11 shrink-0 pr-3 text-right text-muted-foreground/60 tabular-nums select-none"
                >
                  {i + 1}
                </span>
                <span className="whitespace-pre">
                  <YamlLine text={text} />
                </span>
              </li>
            ))}
          </ol>
        </div>
      </RecordSection>
    </div>
  )
}
