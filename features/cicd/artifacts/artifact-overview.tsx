"use client"

import * as React from "react"
import Link from "next/link"
import { PinIcon, PlusIcon, ShieldBanIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { DetailList } from "@/components/shared/detail-list"
import { Eyebrow } from "@/components/shared/eyebrow"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  getRepository,
  type Artifact,
  type CicdEnvironment,
  type PipelineRun,
} from "@/lib/data/cicd"
import { formatBytes, formatDate, formatDateTime } from "@/lib/format"
import { ProviderIcon, chipClass } from "@/features/cicd/kit"
import { cn } from "cn"

import { TAG_PATTERN, addTag, removeTag } from "./actions"
import { ProvenanceChain } from "./provenance-chain"
import { pinnedTags, retentionProtection } from "./selectors"

/** Overview tab: quarantine notice, the provenance chain, tags and metadata. */
export function ArtifactOverview({
  artifact,
  siblings,
  run,
  environments,
  frozenEnvIds,
  onReviewFindings,
}: {
  artifact: Artifact
  /** Other versions of the same name, for "moves from" hints. */
  siblings: Artifact[]
  run?: PipelineRun
  environments: CicdEnvironment[]
  frozenEnvIds: Set<string>
  onReviewFindings: () => void
}) {
  const repo = getRepository(artifact.repoId)
  const protection = retentionProtection(artifact)

  return (
    <div className="flex flex-col gap-6">
      {artifact.quarantined && (
        <div
          role="status"
          className="flex gap-3 rounded-lg border border-warning/35 bg-warning/10 p-3.5"
        >
          <ShieldBanIcon
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-warning-text"
          />
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <p className="font-medium text-warning-text">
              Quarantined: deployments are refused
            </p>
            <p className="text-muted-foreground">
              {artifact.quarantineReason ?? "No reason was recorded."}
            </p>
            <p className="text-xs text-muted-foreground">
              The{" "}
              <Link
                href="/cicd/environments"
                className="underline underline-offset-4 hover:text-foreground"
              >
                environments
              </Link>{" "}
              pre-flight and every deploy pipeline block this digest until the
              quarantine is released.
            </p>
          </div>
        </div>
      )}

      <section className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <Eyebrow as="h3">Provenance chain</Eyebrow>
          <p className="text-xs text-muted-foreground">Commit to runtime</p>
        </div>
        <ProvenanceChain
          artifact={artifact}
          run={run}
          environments={environments}
          frozenEnvIds={frozenEnvIds}
          onReviewFindings={onReviewFindings}
        />
      </section>

      <TagEditor artifact={artifact} siblings={siblings} />

      <section className="flex flex-col gap-3">
        <Eyebrow as="h3">Details</Eyebrow>
        <DetailList
          variant="rows"
          dense
          items={[
            {
              label: "Digest",
              value: artifact.digest,
              mono: true,
              copyable: true,
            },
            { label: "Name", value: artifact.name, mono: true, copyable: true },
            { label: "Type", value: artifact.type },
            { label: "Size", value: formatBytes(artifact.sizeBytes) },
            {
              label: "Repository",
              value: repo ? (
                <Link
                  href={`/cicd/controls?tab=branches&repo=${repo.id}`}
                  className="inline-flex items-center gap-1.5"
                >
                  <ProviderIcon provider={repo.provider} />
                  <span className="font-mono text-xs">{repo.fullName}</span>
                </Link>
              ) : (
                artifact.repoId
              ),
            },
            { label: "Published", value: formatDateTime(artifact.createdAt) },
            {
              label: "Retention",
              value: protection
                ? `Kept: ${protection.toLowerCase()}`
                : artifact.expiresAt
                  ? `Expires ${formatDate(artifact.expiresAt)}`
                  : "Kept until the retention policy removes it",
            },
            { label: "Registry id", value: artifact.id, mono: true },
          ]}
        />
      </section>
    </div>
  )
}

function TagEditor({
  artifact,
  siblings,
}: {
  artifact: Artifact
  siblings: Artifact[]
}) {
  const [draft, setDraft] = React.useState("")
  const value = draft.trim().toLowerCase()
  const exists = artifact.tags.includes(value)
  const invalid = value.length > 0 && (!TAG_PATTERN.test(value) || exists)
  const holderOf = (tag: string) =>
    siblings.find((s) => s.tags.includes(tag))?.version
  const suggestions = pinnedTags.filter((t) => !artifact.tags.includes(t))
  const immutable = (tag: string) =>
    tag === artifact.version || artifact.sha.startsWith(tag)

  function add(tag: string) {
    const result = addTag(artifact.id, tag)
    if (!result) return
    setDraft("")
    toast.success(
      result.movedFrom
        ? `Tag ${tag} moved from ${result.movedFrom} to ${artifact.version}`
        : `Tagged ${artifact.version} as ${tag}`,
      {
        description: pinnedTags.includes(tag)
          ? "Pinned tags are never removed by retention."
          : undefined,
      }
    )
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <Eyebrow as="h3">Tags</Eyebrow>
        <p className="text-xs text-muted-foreground">
          A tag points at one version; adding it here moves it.
        </p>
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
        {artifact.tags.map((tag) => (
          <li
            key={tag}
            className={cn(
              chipClass,
              "h-6 max-w-none gap-1 pr-1",
              immutable(tag) && "pr-2"
            )}
          >
            {pinnedTags.includes(tag) && (
              <PinIcon aria-hidden className="size-3 text-muted-foreground" />
            )}
            {tag}
            {!immutable(tag) && (
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                onClick={() => {
                  if (removeTag(artifact.id, tag))
                    toast(`Tag ${tag} removed from ${artifact.version}`)
                }}
                className="inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <XIcon className="size-3" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (value && !invalid) add(value)
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a tag"
          aria-label="New tag"
          aria-invalid={invalid}
          className="h-8 w-40 font-mono text-xs"
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={!value || invalid}
        >
          <PlusIcon /> Add
        </Button>
        {suggestions.map((tag) => {
          const from = holderOf(tag)
          return (
            <Button
              key={tag}
              type="button"
              variant="ghost"
              size="sm"
              className="font-mono text-xs text-muted-foreground"
              title={from ? `Moves ${tag} here from ${from}` : `Tag as ${tag}`}
              onClick={() => add(tag)}
            >
              <PinIcon /> {tag}
              {from && <span className="font-sans text-2xs">from {from}</span>}
            </Button>
          )
        })}
      </form>
      {invalid && (
        <p className="text-xs text-danger-text">
          {exists
            ? "This version already has that tag."
            : "Lowercase letters, digits, dots, dashes and underscores; up to 40 characters."}
        </p>
      )}
    </section>
  )
}
