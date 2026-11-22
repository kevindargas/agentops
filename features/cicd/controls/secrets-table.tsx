"use client"

import * as React from "react"
import Link from "next/link"
import { createColumnHelper } from "@tanstack/react-table"
import { cn } from "cn"
import {
  KeyRoundIcon,
  LockIcon,
  MoreHorizontalIcon,
  PlusIcon,
  VariableIcon,
} from "lucide-react"

import {
  DataTable,
  DataTableColumnHeader,
  EmptyValue,
  actionsColumnMeta,
  type DataTableFeatures,
  type FacetDef,
} from "@/components/data-table"
import { Section } from "@/components/shared/page-header"
import { StateBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  SECRET_MAX_AGE_DAYS,
  secretHealth,
  secretsNeedingAttention,
  type CicdSecret,
  type SecretHealth,
} from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"
import { formatDate, formatUntil } from "@/lib/format"

import { TimeAgo } from "../kit"
import { pipelineStore, secretStore } from "../store"
import {
  DeleteSecretDialog,
  RotateSecretDialog,
  SecretSheet,
  scopeTargetName,
  usedByPipelines,
} from "./secret-dialogs"
import { daysBetween } from "./shared"

const col = createColumnHelper<DataTableFeatures, CicdSecret>()

const healthRank: Record<SecretHealth, number> = {
  Expired: 0,
  Expiring: 1,
  Stale: 2,
  Valid: 3,
}

function UsedByCell({ secret }: { secret: CicdSecret }) {
  const pipelines = usedByPipelines(secret, pipelineStore.use())
  if (!pipelines.length)
    return <span className="text-xs text-muted-foreground">Unused</span>
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="rounded-xs text-sm tabular-nums underline decoration-muted-foreground/40 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        }
      >
        {pipelines.length} pipeline{pipelines.length === 1 ? "" : "s"}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-2 p-3">
        <PopoverHeader>
          <PopoverTitle className="text-xs font-medium text-muted-foreground">
            Pipelines that read {secret.name}
          </PopoverTitle>
        </PopoverHeader>
        <ul className="-mx-1 max-h-56 overflow-y-auto">
          {pipelines.map((p) => (
            <li key={p.id}>
              <Link
                href={`/cicd/pipelines/${p.id}`}
                className="block truncate rounded-md px-2 py-1 text-sm outline-none hover:bg-muted focus-visible:bg-muted"
              >
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function ExpiryCell({ secret }: { secret: CicdSecret }) {
  if (secret.kind === "variable") return <EmptyValue />
  const health = secretHealth(secret)
  const detail = secret.expiresAt
    ? health === "Expired"
      ? `since ${formatDate(secret.expiresAt, { year: undefined })}`
      : health === "Expiring"
        ? formatUntil(secret.expiresAt)
        : formatDate(secret.expiresAt)
    : health === "Stale"
      ? `over ${SECRET_MAX_AGE_DAYS} days old`
      : "No expiry"
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <StateBadge state={health} size="sm" />
      <span
        className={cn(
          "text-xs tabular-nums",
          health === "Expired"
            ? "text-danger-text"
            : health === "Valid"
              ? "text-muted-foreground"
              : "text-warning-text"
        )}
      >
        {detail}
      </span>
    </span>
  )
}

function RotatedCell({ secret }: { secret: CicdSecret }) {
  const age = daysBetween(secret.lastRotated, NOW)
  const old = secret.kind === "secret" && age > SECRET_MAX_AGE_DAYS
  const aging = secret.kind === "secret" && age > SECRET_MAX_AGE_DAYS * 0.66
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          old ? "bg-destructive" : aging ? "bg-warning" : "bg-success"
        )}
      />
      <TimeAgo
        iso={secret.lastRotated}
        className={cn(
          "text-xs",
          old
            ? "font-medium text-danger-text"
            : aging
              ? "text-warning-text"
              : "text-muted-foreground"
        )}
      />
    </span>
  )
}

/**
 * Secrets and variables. `openId` is the record whose sheet is open
 * (`?secret=`); a secret's value is never rendered anywhere on the page.
 */
export function SecretsTable({
  openId,
  onOpenChange,
}: {
  openId: string | null
  onOpenChange: (id: string | null) => void
}) {
  const secrets = secretStore.use()
  const [creating, setCreating] = React.useState(false)
  const [rotateId, setRotateId] = React.useState<string | null>(null)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)

  const open = secrets.find((s) => s.id === openId) ?? null
  const attention = secretsNeedingAttention(secrets)
  const real = secrets.filter((s) => s.kind === "secret").length

  const columns = col.columns([
    col.accessor("name", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Name" />
      ),
      cell: ({ row }) => {
        const s = row.original
        const Icon = s.kind === "secret" ? KeyRoundIcon : VariableIcon
        return (
          <span className="flex max-w-60 min-w-0 items-start gap-2.5">
            <Icon
              aria-label={s.kind}
              className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0">
              <span className="block truncate font-mono text-xs font-medium">
                {s.name}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {s.description}
              </span>
            </span>
          </span>
        )
      },
      meta: { width: "min-w-48", label: "Name", skeleton: "w-40" },
    }),
    col.accessor("scope", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Scope" />
      ),
      cell: ({ row }) => {
        const target = scopeTargetName(row.original)
        return (
          <span className="block min-w-0">
            <span className="block text-sm">{row.original.scope}</span>
            {target && (
              <span className="block max-w-36 truncate text-xs text-muted-foreground">
                {target}
              </span>
            )}
          </span>
        )
      },
      meta: { width: "w-36", label: "Scope", skeleton: "w-24" },
    }),
    col.display({
      id: "value",
      header: "Value",
      cell: ({ row }) =>
        row.original.kind === "secret" ? (
          <span
            aria-label="Hidden value"
            title="Write-only. Stored secrets are never shown."
            className="font-mono text-xs tracking-widest text-muted-foreground"
          >
            ••••••••
          </span>
        ) : (
          <span className="block max-w-28 truncate font-mono text-xs">
            {row.original.value}
          </span>
        ),
      meta: { width: "w-28", label: "Value", skeleton: "w-16" },
    }),
    col.accessor("protected", {
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title="Protected"
          hint="Only exposed to protected branches and environments."
        />
      ),
      cell: ({ getValue }) =>
        getValue() ? (
          <span className="inline-flex items-center gap-1 text-xs">
            <LockIcon className="size-3 text-muted-foreground" />
            Protected
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Open</span>
        ),
      meta: { width: "w-28", label: "Protected", skeleton: "w-16" },
    }),
    col.accessor("lastRotated", {
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Rotated" />
      ),
      sortFn: "datetime",
      cell: ({ row }) => <RotatedCell secret={row.original} />,
      meta: { width: "w-32", label: "Rotated", skeleton: "w-16" },
    }),
    col.accessor((s) => healthRank[secretHealth(s)], {
      id: "health",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Expiry" />
      ),
      cell: ({ row }) => <ExpiryCell secret={row.original} />,
      meta: { width: "w-44", label: "Expiry", skeleton: "w-24" },
    }),
    col.accessor((s) => s.usedByPipelineIds.length, {
      id: "usedBy",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Used by" />
      ),
      cell: ({ row }) => <UsedByCell secret={row.original} />,
      meta: { width: "w-28", label: "Used by", skeleton: "w-16" },
    }),
    col.display({
      id: "actions",
      cell: ({ row }) => {
        const s = row.original
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Actions for ${s.name}`}
                  className="text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100"
                />
              }
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {s.kind === "secret" && (
                <DropdownMenuItem onClick={() => setRotateId(s.id)}>
                  Rotate
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onOpenChange(s.id)}>
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setDeleteId(s.id)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
      meta: actionsColumnMeta,
    }),
  ])

  const facets: FacetDef<CicdSecret>[] = [
    {
      id: "kind",
      title: "Kind",
      options: [
        { value: "secret", label: "Secret" },
        { value: "variable", label: "Variable" },
      ],
      getValue: (s) => s.kind,
    },
    {
      id: "scope",
      title: "Scope",
      options: ["Organization", "Repository", "Environment"].map((v) => ({
        value: v,
        label: v,
      })),
      getValue: (s) => s.scope,
    },
    {
      id: "health",
      title: "Rotation",
      options: ["Expired", "Expiring", "Stale", "Valid"].map((v) => ({
        value: v,
        label: v,
      })),
      getValue: (s) => secretHealth(s),
    },
  ]

  return (
    <Section
      title="Secrets and variables"
      count={secrets.length}
      description={
        attention.length
          ? `${attention.length} of ${real} secrets need rotating: ${attention.map((s) => s.name).join(", ")}.`
          : `All ${real} secrets are in date.`
      }
      className="min-w-0"
    >
      <DataTable
        columns={columns}
        data={secrets}
        getRowId={(s) => s.id}
        getSearchText={(s) =>
          `${s.name} ${s.description} ${s.scope} ${scopeTargetName(s) ?? ""}`
        }
        searchPlaceholder="Search secrets and variables..."
        facets={facets}
        initialSorting={[{ id: "health", desc: false }]}
        onRowClick={(s) => onOpenChange(s.id)}
        pageSize={20}
        totalLabel="entries"
        caption="Secrets and variables with scope, rotation age, expiry and the pipelines that read them"
        emptyIcon={<KeyRoundIcon />}
        emptyTitle="No secrets or variables"
        emptyMessage="Add one to make it available to pipelines."
        emptyAction={
          <Button size="sm" onClick={() => setCreating(true)}>
            <PlusIcon /> New secret
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={() => setCreating(true)}>
            <PlusIcon /> New secret
          </Button>
        }
      />

      <SecretSheet
        secret={creating ? "new" : open}
        onOpenChange={(o) => {
          if (o) return
          setCreating(false)
          onOpenChange(null)
        }}
        onRotate={setRotateId}
        onDelete={setDeleteId}
      />
      <RotateSecretDialog
        secret={secrets.find((s) => s.id === rotateId) ?? null}
        onOpenChange={(o) => !o && setRotateId(null)}
      />
      <DeleteSecretDialog
        secret={secrets.find((s) => s.id === deleteId) ?? null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        onDeleted={(id) => {
          if (openId === id) onOpenChange(null)
        }}
      />
    </Section>
  )
}
