"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, CopyIcon, DownloadIcon, FileCode2Icon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

type TokenKind =
  "plain" | "comment" | "key" | "string" | "scalar" | "expr" | "punct"

interface Token {
  kind: TokenKind
  text: string
}

const tokenClass: Record<TokenKind, string> = {
  plain: "",
  comment: "text-muted-foreground italic",
  key: "text-info-text",
  string: "text-success-text",
  scalar: "text-warning-text",
  expr: "text-brand",
  punct: "text-muted-foreground",
}

/** Split a value into expressions (`${{ … }}`), quoted strings and scalars. */
function tokenizeValue(value: string): Token[] {
  const out: Token[] = []
  const re =
    /(\$\{\{.*?\}\})|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b(?:true|false|null)\b|\b\d+(?:\.\d+)?\b)|([[\],{}])/g
  let last = 0
  for (const m of value.matchAll(re)) {
    const at = m.index ?? 0
    if (at > last) out.push({ kind: "plain", text: value.slice(last, at) })
    if (m[1]) out.push({ kind: "expr", text: m[1] })
    else if (m[2]) {
      // Expressions inside a quoted string keep their own colour.
      const parts = m[2].split(/(\$\{\{.*?\}\})/g)
      for (const part of parts) {
        if (!part) continue
        out.push({
          kind: part.startsWith("${{") ? "expr" : "string",
          text: part,
        })
      }
    } else if (m[3]) out.push({ kind: "scalar", text: m[3] })
    else out.push({ kind: "punct", text: m[4] })
    last = at + m[0].length
  }
  if (last < value.length) out.push({ kind: "plain", text: value.slice(last) })
  return out
}

/** Small YAML line tokenizer: enough for generated pipeline config. */
export function tokenizeYamlLine(line: string): Token[] {
  const indent = line.match(/^\s*/)?.[0] ?? ""
  const rest = line.slice(indent.length)
  const out: Token[] = indent ? [{ kind: "plain", text: indent }] : []
  if (!rest) return out
  if (rest.startsWith("#")) return [...out, { kind: "comment", text: rest }]
  let body = rest
  if (body.startsWith("- ")) {
    out.push({ kind: "punct", text: "- " })
    body = body.slice(2)
  }
  const key = body.match(/^([\w.-]+)(:)(\s|$)/)
  if (key) {
    out.push({ kind: "key", text: key[1] }, { kind: "punct", text: ":" })
    body = body.slice(key[1].length + 1)
  }
  return [...out, ...tokenizeValue(body)]
}

/** Longest common subsequence over lines: which lines of `next` are new. */
export function diffLines(prev: string, next: string) {
  const a = prev.split("\n")
  const b = next.split("\n")
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1])
  const added = new Set<number>()
  let removed = 0
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removed++
      i++
    } else {
      added.add(j)
      j++
    }
  }
  removed += a.length - i
  for (; j < b.length; j++) added.add(j)
  return { added, removed }
}

/**
 * Read-only YAML with line numbers, token colours from the semantic palette
 * (so it follows the theme and accent) and, when `baseline` is given, a
 * gutter mark on every line that differs from the saved config.
 */
export function YamlView({
  text,
  baseline,
  filename,
  className,
  maxHeight = "max-h-[38rem]",
}: {
  text: string
  /** Saved config to compare against; changed lines are marked. */
  baseline?: string
  filename: string
  className?: string
  maxHeight?: string
}) {
  const [copied, setCopied] = React.useState(false)
  const lines = React.useMemo(() => text.split("\n"), [text])
  const diff = React.useMemo(
    () =>
      baseline !== undefined && baseline !== text
        ? diffLines(baseline, text)
        : undefined,
    [baseline, text]
  )
  const gutter = String(lines.length).length

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error("Clipboard is not available in this browser")
    }
  }

  function download() {
    const blob = new Blob([text], { type: "text/yaml" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename.split("/").pop() ?? "pipeline.yml"
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-card-foreground",
        className
      )}
    >
      <div className="flex items-center gap-2 border-b bg-muted/40 py-1.5 pr-1.5 pl-3">
        <FileCode2Icon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-mono text-xs">{filename}</span>
        <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">
          {lines.length} lines
        </span>
        {diff && (
          <span className="inline-flex items-center gap-1.5 font-mono text-2xs tabular-nums">
            <span className="text-success-text">+{diff.added.size}</span>
            <span className="text-danger-text">-{diff.removed}</span>
            <span className="font-sans text-muted-foreground">unsaved</span>
          </span>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="sm" onClick={download}>
            <DownloadIcon /> <span className="hidden sm:inline">Download</span>
            <span className="sr-only sm:hidden">Download</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
      <pre
        aria-label={`${filename} contents`}
        className={cn(
          "overflow-auto py-3 font-mono text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
          maxHeight
        )}
      >
        <code className="grid min-w-max">
          {lines.map((line, i) => {
            const changed = diff?.added.has(i)
            return (
              <span
                key={i}
                data-changed={changed || undefined}
                className={cn(
                  "flex border-l-2 border-transparent pr-4",
                  changed && "border-success bg-success/10"
                )}
              >
                <span
                  aria-hidden
                  className="shrink-0 pr-4 pl-3 text-right text-muted-foreground/60 tabular-nums select-none"
                  style={{ width: `${gutter + 3.5}ch` }}
                >
                  {i + 1}
                </span>
                <span className="whitespace-pre">
                  {tokenizeYamlLine(line).map((t, k) => (
                    <span key={k} className={tokenClass[t.kind]}>
                      {t.text}
                    </span>
                  ))}
                  {line === "" && " "}
                </span>
              </span>
            )
          })}
        </code>
      </pre>
    </div>
  )
}
