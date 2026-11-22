"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, CopyIcon, GitCommitHorizontalIcon } from "lucide-react"

import { UserChip } from "@/components/shared/user-chip"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { chipClass } from "./chips"
import { shortSha } from "./format"

/** Copy-to-clipboard with a short "copied" state; shared by the mono chips. */
function useCopy(value: string) {
  const [copied, setCopied] = React.useState(false)
  const timer = React.useRef<number | undefined>(undefined)
  React.useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = React.useCallback(
    async (event?: React.SyntheticEvent) => {
      // Chips often sit inside clickable rows and links.
      event?.preventDefault()
      event?.stopPropagation()
      try {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1400)
      } catch {
        /* clipboard unavailable (insecure context): fail silently */
      }
    },
    [value]
  )
  return { copied, copy }
}

const copyChipClass =
  "cursor-pointer transition-colors outline-none hover:bg-muted-foreground/15 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"

export interface CommitRefProps {
  /** Full 40-character sha; the chip shows the first seven. */
  sha: string
  /** Commit subject. Truncates to one line; the full text is in `title`. */
  message?: string
  /** Author (`u-`), rendered as an avatar after the message. */
  authorId?: string
  /** Show the author's name next to the avatar. Off by default. */
  showAuthorName?: boolean
  /** Disable click-to-copy (the sha renders as a static chip). */
  copyable?: boolean
  className?: string
}

/**
 * Commit reference: short sha in mono (click to copy the full sha), then the
 * subject line, then the author. Give it a width (`className="max-w-80"` or a
 * `min-w-0` flex/grid cell) and the message truncates.
 */
export function CommitRef({
  sha,
  message,
  authorId,
  showAuthorName = false,
  copyable = true,
  className,
}: CommitRefProps) {
  const { copied, copy } = useCopy(sha)
  const short = shortSha(sha)
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-2",
        className
      )}
    >
      {copyable ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={copy}
                aria-label={
                  copied ? "Commit sha copied" : `Copy commit sha ${short}`
                }
                className={cn(chipClass, copyChipClass, "shrink-0")}
              />
            }
          >
            {copied ? (
              <CheckIcon className="text-success-text!" aria-hidden />
            ) : (
              <GitCommitHorizontalIcon aria-hidden />
            )}
            {short}
          </TooltipTrigger>
          <TooltipContent>{copied ? "Copied" : "Copy full sha"}</TooltipContent>
        </Tooltip>
      ) : (
        <span className={cn(chipClass, "shrink-0")}>
          <GitCommitHorizontalIcon aria-hidden />
          {short}
        </span>
      )}
      {message && (
        <span className="min-w-0 truncate text-sm" title={message}>
          {message}
        </span>
      )}
      {authorId && (
        <UserChip
          userId={authorId}
          size="xs"
          hideName={!showAuthorName}
          className="shrink-0 text-xs text-muted-foreground"
        />
      )}
    </span>
  )
}

export interface MonoTagProps {
  /** Text to show. Also the copied value unless `copyValue` is set. */
  value: string
  /** Copy this instead of `value` (e.g. the full digest behind a short one). */
  copyValue?: string
  /** Click to copy. Off by default: versions rarely need it, digests do. */
  copyable?: boolean
  /** Leading icon, e.g. `<TagIcon />` or `<FingerprintIcon />`. */
  icon?: React.ReactNode
  /** `outline` sits on tinted surfaces; `muted` (default) on cards. */
  variant?: "muted" | "outline"
  className?: string
}

/**
 * Mono chip for versions, digests, image tags, runner labels and ids. With
 * `copyable` it becomes a button that copies and shows a copy affordance on
 * hover. For digests pass `value={shortDigest(d)} copyValue={d}`.
 */
export function MonoTag({
  value,
  copyValue,
  copyable = false,
  icon,
  variant = "muted",
  className,
}: MonoTagProps) {
  const { copied, copy } = useCopy(copyValue ?? value)
  const look = cn(
    chipClass,
    "tabular-nums",
    variant === "outline" && "border bg-card",
    className
  )
  if (!copyable) {
    return (
      <span className={look} title={copyValue ?? value}>
        {icon}
        <span className="truncate">{value}</span>
      </span>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Copied" : `Copy ${copyValue ?? value}`}
            className={cn(look, copyChipClass, "group/mono")}
          />
        }
      >
        {icon}
        <span className="truncate">{value}</span>
        {copied ? (
          <CheckIcon className="text-success-text!" aria-hidden />
        ) : (
          <CopyIcon
            aria-hidden
            className="opacity-50 transition-opacity group-hover/mono:opacity-100"
          />
        )}
      </TooltipTrigger>
      <TooltipContent>{copied ? "Copied" : "Copy"}</TooltipContent>
    </Tooltip>
  )
}
