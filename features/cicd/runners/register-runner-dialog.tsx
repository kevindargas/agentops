"use client"

import * as React from "react"
import { CheckIcon, CopyIcon, PlusIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  CICD_ORG,
  RUNNER_VERSION,
  cicdHash,
  type Runner,
  type RunnerPool,
} from "@/lib/data/cicd"

import { nextRunnerId, registerRunner } from "./fleet"
import { report } from "./runner-actions"

type TargetOs = "linux" | "macos" | "windows"

const osItems: { value: TargetOs; label: string }[] = [
  { value: "linux", label: "Linux" },
  { value: "macos", label: "macOS" },
  { value: "windows", label: "Windows" },
]

/** A registration token that is obviously not real: fixed prefix, seeded tail. */
function sampleToken(seed: string) {
  const tail = cicdHash(seed).toString(36).toUpperCase().padStart(8, "0")
  return `SAMPLE-REG-${tail.slice(0, 4)}-${tail.slice(4, 8)}`
}

function registrationCommand(
  pool: RunnerPool,
  os: TargetOs,
  name: string
): string {
  const arch = pool.arch === "arm64" ? "arm64" : "x64"
  const pkg = `actions-runner-${os === "macos" ? "osx" : os === "windows" ? "win" : "linux"}-${arch}-${RUNNER_VERSION}`
  const url = `https://runners.example.com/${CICD_ORG}`
  const token = sampleToken(`${pool.id}:${name}`)
  const labels = pool.labels.join(",")
  if (os === "windows")
    return [
      `Invoke-WebRequest -Uri https://downloads.example.com/${pkg}.zip -OutFile runner.zip`,
      `Expand-Archive runner.zip -DestinationPath .`,
      `./config.cmd --url ${url} \``,
      `  --token ${token} \``,
      `  --name ${name} --labels ${labels} --unattended`,
      `./run.cmd`,
    ].join("\n")
  return [
    `curl -fsSL https://downloads.example.com/${pkg}.tar.gz | tar xz`,
    `./config.sh --url ${url} \\`,
    `  --token ${token} \\`,
    `  --name ${name} --labels ${labels} --unattended`,
    `./run.sh`,
  ].join("\n")
}

/**
 * Register a runner: pick the pool and the machine's OS, copy the generated
 * command, then add the runner. It appears as Provisioning and comes online a
 * few seconds later, the way a real agent would after its first heartbeat.
 */
export function RegisterRunnerDialog({
  open,
  initialPoolId,
  pools,
  runners,
  onOpenChange,
  onRegistered,
}: {
  open: boolean
  initialPoolId?: string
  pools: RunnerPool[]
  runners: Runner[]
  onOpenChange: (open: boolean) => void
  onRegistered?: (runnerId: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {open && (
          <RegisterForm
            initialPoolId={initialPoolId}
            pools={pools}
            runners={runners}
            onClose={() => onOpenChange(false)}
            onRegistered={onRegistered}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RegisterForm({
  initialPoolId,
  pools,
  runners,
  onClose,
  onRegistered,
}: {
  initialPoolId?: string
  pools: RunnerPool[]
  runners: Runner[]
  onClose: () => void
  onRegistered?: (runnerId: string) => void
}) {
  const [poolId, setPoolId] = React.useState(
    pools.find((p) => p.id === initialPoolId)?.id ?? pools[0]?.id ?? ""
  )
  const [os, setOs] = React.useState<TargetOs>("linux")
  const [copied, setCopied] = React.useState(false)
  const pool = pools.find((p) => p.id === poolId)
  const name = nextRunnerId(poolId, runners).replace(/^rnr-/, "")
  const command = pool ? registrationCommand(pool, os, name) : ""
  const members = runners.filter((r) => r.poolId === poolId).length
  const atCeiling = Boolean(pool?.autoscale && members >= pool.autoscale.max)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Register a runner</DialogTitle>
        <DialogDescription>
          Run the command on the machine, then add it here. The runner shows up
          as provisioning until its agent sends a first heartbeat.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field>
          <FieldLabel htmlFor="register-pool">Pool</FieldLabel>
          <Select
            items={pools.map((p) => ({ value: p.id, label: p.name }))}
            value={poolId}
            onValueChange={(v) => v && setPoolId(String(v))}
          >
            <SelectTrigger id="register-pool" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pools.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="register-os">Machine OS</FieldLabel>
          <Select
            items={osItems}
            value={os}
            onValueChange={(v) => v && setOs(v as TargetOs)}
          >
            <SelectTrigger id="register-os" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {osItems.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {pool && (
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel>Registration command</FieldLabel>
            <Badge variant="outline" className="text-muted-foreground">
              Sample token, not a credential
            </Badge>
          </div>
          <div className="relative min-w-0 rounded-lg border bg-muted/50">
            <pre className="overflow-x-auto p-3 pr-12 font-mono text-xs leading-relaxed">
              <code>{command}</code>
            </pre>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={copy}
              aria-label={copied ? "Copied" : "Copy command"}
              className="absolute top-1.5 right-1.5 bg-muted/80 text-muted-foreground backdrop-blur-sm"
            >
              {copied ? (
                <CheckIcon className="text-success-text" />
              ) : (
                <CopyIcon />
              )}
            </Button>
          </div>
          <FieldDescription>
            Joins{" "}
            <span className="font-medium text-foreground">{pool.name}</span> as{" "}
            <span className="font-mono text-foreground">{name}</span> with
            labels <span className="font-mono">{pool.labels.join(", ")}</span>.{" "}
            {atCeiling
              ? `The pool is at its autoscaling ceiling of ${pool.autoscale?.max}; this runner is added on top of it.`
              : `The pool has ${members} runner${members === 1 ? "" : "s"} today.`}
          </FieldDescription>
        </Field>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!pool}
          onClick={() => {
            const result = registerRunner(poolId)
            if (report(result) && result.runnerId)
              onRegistered?.(result.runnerId)
            onClose()
          }}
        >
          <PlusIcon /> Add runner
        </Button>
      </DialogFooter>
    </>
  )
}
