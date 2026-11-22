"use client"

import { setUrlParams, useUrlParam } from "../use-url-state"
import { CountPill } from "@/components/shared/count-pill"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { freezeStatus, secretsNeedingAttention } from "@/lib/data/cicd"

import { useEngineNow } from "../engine"
import { freezeWindowStore, gateStore, repoStore, secretStore } from "../store"
import { BranchProtectionTable } from "./branch-protection"
import { FreezeTimeline } from "./freeze-timeline"
import { GateSheet } from "./gate-sheet"
import { GatesMatrix } from "./gates-matrix"
import { PostureHeader } from "./posture-header"
import { SecretsTable } from "./secrets-table"
import { isControlsTab, protectionLevel, type ControlsTab } from "./shared"

/** Tab a deep-linked record lives on, so `?gate=` alone still lands right. */
function tabFor(
  tab: string | null,
  ids: { secret: string | null; freeze: string | null; repo: string | null }
): ControlsTab {
  if (isControlsTab(tab)) return tab
  if (ids.secret) return "secrets"
  if (ids.freeze) return "freezes"
  if (ids.repo) return "branches"
  return "gates"
}

/** Active freeze count, on the engine clock. Isolated so only the pill ticks. */
function ActiveFreezePill({ inverse }: { inverse: boolean }) {
  const windows = freezeWindowStore.use()
  const now = useEngineNow()
  const active = windows.filter((w) => freezeStatus(w, now) === "Active").length
  if (!active) return null
  return (
    <CountPill
      count={active}
      label="active"
      tone={inverse ? "inverse" : "warning"}
      className="ml-1"
    />
  )
}

/**
 * /cicd/controls: the guardrails of delivery. The URL is the source of
 * truth: `?tab=` (gates, secrets, freezes, branches) plus one sheet param
 * per tab (`?gate=`, `?secret=`, `?freeze=`, `?repo=`).
 */
export function ControlsView() {
  const [tabParam] = useUrlParam("tab")
  const [gateId, setGateId] = useUrlParam("gate")
  const [secretId, setSecretId] = useUrlParam("secret")
  const [freezeId, setFreezeId] = useUrlParam("freeze")
  const [repoId, setRepoId] = useUrlParam("repo")

  const gates = gateStore.use()
  const secrets = secretStore.use()
  const repos = repoStore.use()

  const tab = tabFor(tabParam, {
    secret: secretId,
    freeze: freezeId,
    repo: repoId,
  })
  const attention = secretsNeedingAttention(secrets).length
  const weak = repos.filter(
    (r) => protectionLevel(r.branchProtection) !== "Protected"
  ).length
  const openGate = gates.find((g) => g.id === gateId) ?? null

  const pill = (value: ControlsTab, count: number, alert = false) =>
    count > 0 && (
      <CountPill
        count={count}
        tone={tab === value ? "inverse" : alert ? "warning" : "muted"}
        className="ml-1"
      />
    )

  return (
    <>
      <PostureHeader />
      <Tabs
        value={tab}
        onValueChange={(v) => {
          if (!isControlsTab(String(v))) return
          // Sheets belong to a tab; leaving it closes them.
          setUrlParams({
            tab: v === "gates" ? null : String(v),
            gate: null,
            secret: null,
            freeze: null,
            repo: null,
          })
        }}
        className="gap-4"
      >
        <TabsList>
          <TabsTrigger value="gates">
            Policy gates
            {pill("gates", gates.length)}
          </TabsTrigger>
          <TabsTrigger value="secrets">
            Secrets
            {attention > 0
              ? pill("secrets", attention, true)
              : pill("secrets", secrets.length)}
          </TabsTrigger>
          <TabsTrigger value="freezes">
            Freeze windows
            <ActiveFreezePill inverse={tab === "freezes"} />
          </TabsTrigger>
          <TabsTrigger value="branches">
            Branch protection
            {pill("branches", weak, true)}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="gates">
          <GatesMatrix onOpenGate={setGateId} />
        </TabsContent>
        <TabsContent value="secrets">
          <SecretsTable openId={secretId} onOpenChange={setSecretId} />
        </TabsContent>
        <TabsContent value="freezes">
          <FreezeTimeline openId={freezeId} onOpenChange={setFreezeId} />
        </TabsContent>
        <TabsContent value="branches">
          <BranchProtectionTable openId={repoId} onOpenChange={setRepoId} />
        </TabsContent>
      </Tabs>

      <GateSheet gate={openGate} onOpenChange={(o) => !o && setGateId(null)} />
    </>
  )
}
