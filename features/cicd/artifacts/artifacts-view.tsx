"use client"

import { setUrlParams, useUrlParam } from "../use-url-state"
import * as React from "react"
import { ArchiveIcon } from "lucide-react"

import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import { Button } from "@/components/ui/button"
import { activeFreezeFor, type Artifact } from "@/lib/data/cicd"
import { formatBytes } from "@/lib/format"

import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  runStore,
} from "../store"
import { retentionStore } from "./actions"
import { ArtifactDialogs, type ArtifactDialogState } from "./artifact-dialogs"
import { ArtifactSheet, isArtifactView } from "./artifact-sheet"
import { ArtifactsTable, type ArtifactRowActions } from "./artifacts-table"
import { ExposureStrip } from "./exposure-strip"
import { RetentionSheet } from "./retention-sheet"
import { registryStats, retentionPreview } from "./selectors"

/**
 * /cicd/artifacts. The registry read as a supply-chain surface: stat cards,
 * the runtime exposure strip, the table and the detail sheet all render from
 * `artifactStore`, so accepting a risk, quarantining or cleaning up moves
 * every number at once. The environments pre-flight reads the same store.
 *
 * Query params: `?artifact=<art-id>` opens the sheet and `?view=` picks its
 * tab; `?env=<env-id>` and `?repo=<repo-id>` preselect facets; `?q=` seeds the
 * search; `?panel=retention` opens the retention editor.
 */
export function ArtifactsView() {
  const artifacts = artifactStore.use()
  const environments = environmentStore.use()
  const deployments = deploymentStore.use()
  const runs = runStore.use()
  const windows = freezeWindowStore.use()
  const { policy } = retentionStore.use()

  const [artifactId, setArtifactId] = useUrlParam("artifact")
  const [viewParam] = useUrlParam("view")
  const [envId] = useUrlParam("env")
  const [repoId] = useUrlParam("repo")
  const [query] = useUrlParam("q")
  const [panel, setPanel] = useUrlParam("panel")
  const [dialog, setDialog] = React.useState<ArtifactDialogState>(null)

  const frozenEnvIds = new Set(
    environments.filter((e) => activeFreezeFor(e.id, windows)).map((e) => e.id)
  )
  const stats = registryStats(artifacts)
  const cleanup = retentionPreview(artifacts, policy)
  const selected = artifacts.find((a) => a.id === artifactId)
  const view = isArtifactView(viewParam) ? viewParam : "overview"
  const validEnv = environments.some((e) => e.id === envId) ? envId : null

  const actions: ArtifactRowActions = {
    onOpen: (id, v) =>
      setUrlParams({
        artifact: id,
        view: v && v !== "overview" ? v : null,
      }),
    onQuarantine: (a: Artifact) =>
      setDialog({ kind: "quarantine", artifact: a }),
    onRelease: (a: Artifact) => setDialog({ kind: "release", artifact: a }),
    onDelete: (a: Artifact) => setDialog({ kind: "delete", artifact: a }),
  }

  const initialFacets = {
    ...(validEnv ? { env: [validEnv] } : {}),
    ...(repoId ? { repo: [repoId] } : {}),
  }

  const exposed = stats.exposure.Critical + stats.exposure.High

  // The seeded findings are shuffled with a comparator-driven sort, which
  // Node and the browser resolve differently, so the server snapshot cannot
  // be trusted to match. Hold the skeleton until the client list is in.

  return (
    <>
      <StatGrid columns={5}>
        <StatCard
          label="Artifacts"
          value={stats.total}
          hint={`${stats.names} images and packages · ${stats.deployed} running`}
        />
        <StatCard
          label="Storage used"
          value={formatBytes(stats.storageBytes)}
          hint={
            cleanup.reclaimBytes > 0
              ? `${formatBytes(cleanup.reclaimBytes)} reclaimable`
              : "Nothing to reclaim"
          }
        />
        <StatCard
          label="Unsigned"
          value={stats.unsigned}
          upIsGood={false}
          hint={
            stats.unsigned === 0
              ? "Every artifact is signed"
              : stats.unsignedDeployed > 0
                ? `${stats.unsignedDeployed} running in an environment`
                : `None running · ${stats.belowSlsa2} below SLSA 2`
          }
        />
        <StatCard
          label="Critical + high, running"
          value={exposed}
          hint={
            exposed === 0
              ? "Nothing critical or high is deployed"
              : `${stats.exposure.Critical} critical · ${stats.exposure.High} high in ${stats.exposedArtifacts} artifacts`
          }
        />
        <StatCard
          label="Retention cleanup"
          value={cleanup.candidates.length}
          hint={
            cleanup.candidates.length
              ? "Past policy · review and clean up"
              : "Registry is within policy"
          }
          href="/cicd/artifacts?panel=retention"
        />
      </StatGrid>

      <ExposureStrip
        artifacts={artifacts}
        environments={environments}
        frozenEnvIds={frozenEnvIds}
        selectedEnvId={validEnv}
        onSelect={(id) => setUrlParams({ env: id })}
      />

      <ArtifactsTable
        // Facets are seeded once per `?env=` / `?repo=`; the table never
        // writes those params itself.
        key={`${validEnv ?? ""}|${repoId ?? ""}`}
        artifacts={artifacts}
        environments={environments}
        runs={runs}
        frozenEnvIds={frozenEnvIds}
        initialFacets={initialFacets}
        initialSearch={query ?? undefined}
        actions={actions}
        toolbar={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPanel("retention")}
          >
            <ArchiveIcon /> Retention policy
          </Button>
        }
      />

      <ArtifactSheet
        open={Boolean(artifactId)}
        artifact={selected}
        missingId={artifactId ?? undefined}
        view={view}
        onViewChange={(v) =>
          setUrlParams({ view: v === "overview" ? null : v })
        }
        onClose={() => setUrlParams({ artifact: null, view: null })}
        artifacts={artifacts}
        runs={runs}
        environments={environments}
        deployments={deployments}
        frozenEnvIds={frozenEnvIds}
        onQuarantine={actions.onQuarantine}
        onRelease={actions.onRelease}
        onDelete={actions.onDelete}
      />

      <RetentionSheet
        open={panel === "retention"}
        onClose={() => setPanel(null)}
        artifacts={artifacts}
      />

      <ArtifactDialogs
        state={dialog}
        onClose={() => setDialog(null)}
        onDeleted={(id) => {
          if (id === artifactId) setArtifactId(null)
        }}
      />
    </>
  )
}
