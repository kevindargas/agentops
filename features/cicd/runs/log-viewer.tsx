"use client"

import * as React from "react"
import { cn } from "cn"
import {
  ArrowDownToLineIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  OctagonAlertIcon,
  SearchIcon,
  WrapTextIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  getJobLog,
  jobLogText,
  jobStartedAt,
  type JobLogStep,
  type LogLevel,
  type LogLine,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"

import { JobStatusIcon, KitMotion, formatSeconds } from "../kit"

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const levelText: Record<LogLevel, string> = {
  info: "text-foreground/85",
  cmd: "font-semibold text-foreground",
  warn: "text-warning-text",
  error: "text-danger-text",
  debug: "text-muted-foreground",
}

const levelRow: Partial<Record<LogLevel, string>> = {
  warn: "border-l-warning bg-warning/10",
  error: "border-l-destructive bg-destructive/10",
}

/** Steps that deserve to be open when the job needs attention. */
const ATTENTION = new Set(["Failed", "Running", "Waiting approval", "Canceled"])

function copyText(text: string, done: string, description?: string) {
  void navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success(done, { description }))
    .catch(() => toast.error("Clipboard is not available in this browser"))
}

/** `12:43:24.667` in UTC, from the job start plus the line offset. */
function clockLabel(startMs: number | undefined, offsetMs: number) {
  if (startMs === undefined) return `+${(offsetMs / 1000).toFixed(3)}s`
  return new Date(startMs + offsetMs).toISOString().slice(11, 23)
}

interface Match {
  n: number
  /** Occurrence index within the line. */
  k: number
}

function findMatches(log: JobLogStep[], query: string): Match[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: Match[] = []
  for (const step of log)
    for (const line of step.lines) {
      const text = line.text.toLowerCase()
      let from = 0
      let k = 0
      for (;;) {
        const at = text.indexOf(q, from)
        if (at < 0) break
        out.push({ n: line.n, k: k++ })
        from = at + q.length
      }
    }
  return out
}

/** Line text with search hits wrapped in `<mark>`. */
function Highlighted({
  text,
  query,
  current,
}: {
  text: string
  query: string
  /** Occurrence index of the active match in this line, if it is here. */
  current?: number
}) {
  const q = query.trim().toLowerCase()
  if (!q) return text
  const lower = text.toLowerCase()
  const parts: React.ReactNode[] = []
  let from = 0
  let k = 0
  for (;;) {
    const at = lower.indexOf(q, from)
    if (at < 0) break
    if (at > from) parts.push(text.slice(from, at))
    const active = k === current
    parts.push(
      <mark
        key={at}
        data-match-current={active ? "" : undefined}
        className={cn(
          "rounded-xs text-foreground",
          active
            ? "bg-warning text-warning-foreground ring-1 ring-warning"
            : "bg-warning/30"
        )}
      >
        {text.slice(at, at + q.length)}
      </mark>
    )
    from = at + q.length
    k++
  }
  if (!parts.length) return text
  parts.push(text.slice(from))
  return parts
}

function ToolbarButton({
  label,
  pressed,
  onClick,
  disabled,
  children,
}: {
  label: string
  pressed?: boolean
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
            className={cn(
              "text-muted-foreground hover:text-foreground",
              pressed && "bg-muted text-foreground"
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Bring `el` into the visible part of `box` without moving the page. */
function revealInside(box: HTMLElement, el: HTMLElement, center = true) {
  const boxRect = box.getBoundingClientRect()
  const rect = el.getBoundingClientRect()
  const sticky = 36
  const above = rect.top < boxRect.top + sticky
  const below = rect.bottom > boxRect.bottom
  if (!above && !below) return
  const offset = rect.top - boxRect.top + box.scrollTop
  box.scrollTop = center
    ? offset - box.clientHeight / 2 + rect.height / 2
    : above
      ? offset - sticky
      : offset - box.clientHeight + rect.height + 8
}

/* -------------------------------------------------------------------------- */
/* Viewer                                                                      */
/* -------------------------------------------------------------------------- */

export interface LogViewerProps {
  run: PipelineRun
  job: RunJob
  /** Highlighted line, from `?line=`. */
  line?: number
  onLineChange: (line: number | undefined) => void
  className?: string
}

/**
 * Job log: step groups with status and duration, line numbers that deep-link,
 * level colouring, search with match navigation, jump to the first error,
 * timestamps and wrap toggles, follow-tail while the job runs, copy and a
 * real download. Mount it with `key={job.id}` so its view state resets when
 * the selection changes.
 *
 * Job logs in this dataset are short (tens of lines), so every visible line
 * is rendered; collapsed steps render none.
 */
export function LogViewer({
  run,
  job,
  line,
  onLineChange,
  className,
}: LogViewerProps) {
  const log = getJobLog(run, job.id)
  const running = job.status === "Running"
  const startIso = jobStartedAt(run, job)
  const startMs = startIso ? new Date(startIso).getTime() : undefined

  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({})
  const [query, setQuery] = React.useState("")
  const [matchAt, setMatchAt] = React.useState(0)
  const [timestamps, setTimestamps] = React.useState(false)
  const [wrap, setWrap] = React.useState(false)
  const [follow, setFollow] = React.useState(true)
  const boxRef = React.useRef<HTMLDivElement>(null)
  const searchRef = React.useRef<HTMLInputElement>(null)

  const lineCount = log.reduce((n, s) => n + s.lines.length, 0)
  const errorLines = log.flatMap((s) =>
    s.lines.filter((l) => l.level === "error")
  )
  const matches = findMatches(log, query)
  const current = matches.length
    ? matches[((matchAt % matches.length) + matches.length) % matches.length]
    : undefined
  const currentIndex = current ? matches.indexOf(current) : -1
  const matchLines = new Set(matches.map((m) => m.n))
  const needsAttention = log.some((s) => ATTENTION.has(s.status))

  const stepOf = (n: number) =>
    log.find((s) => s.lines.some((l) => l.n === n))?.stepId

  const isOpen = (step: JobLogStep) =>
    overrides[step.stepId] ??
    ((query.trim() !== "" && step.lines.some((l) => matchLines.has(l.n))) ||
      (line !== undefined && step.lines.some((l) => l.n === line)) ||
      (needsAttention ? ATTENTION.has(step.status) : true))

  const openCount = log.filter((s) => s.lines.length && isOpen(s)).length
  const allOpen = openCount === log.filter((s) => s.lines.length).length

  // Scroll the linked line into view: on arrival and whenever it changes.
  React.useEffect(() => {
    const box = boxRef.current
    if (!box || line === undefined) return
    const el = box.querySelector<HTMLElement>(`[data-line="${line}"]`)
    if (el) revealInside(box, el)
  }, [line])

  // Keep the active search hit in view.
  React.useEffect(() => {
    const box = boxRef.current
    const el = box?.querySelector<HTMLElement>("[data-match-current]")
    if (box && el) revealInside(box, el)
  }, [currentIndex, query])

  // Follow the tail while the job runs.
  React.useEffect(() => {
    const box = boxRef.current
    if (box && running && follow) box.scrollTop = box.scrollHeight
  }, [lineCount, running, follow])

  function onScroll(event: React.UIEvent<HTMLDivElement>) {
    if (!running) return
    const box = event.currentTarget
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 24
    if (atBottom !== follow) setFollow(atBottom)
  }

  function step(delta: number) {
    if (!matches.length) return
    const next =
      (((currentIndex < 0 ? 0 : currentIndex + delta) % matches.length) +
        matches.length) %
      matches.length
    const id = stepOf(matches[next].n)
    if (id) setOverrides((o) => (o[id] === false ? { ...o, [id]: true } : o))
    setMatchAt(next)
  }

  function jumpToFirstError() {
    const first = errorLines[0]
    if (!first) return
    const id = stepOf(first.n)
    if (id) setOverrides((o) => ({ ...o, [id]: true }))
    onLineChange(first.n)
    // Same line as before: the effect will not fire, so reveal it here.
    const box = boxRef.current
    const el = box?.querySelector<HTMLElement>(`[data-line="${first.n}"]`)
    if (box && el) revealInside(box, el)
  }

  function toggleAll() {
    setOverrides(Object.fromEntries(log.map((s) => [s.stepId, !allOpen])))
  }

  function download() {
    const file = `${run.id}-${job.id}.log`
    const text = jobLogText(run, job.id)
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = file
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast.success(`Downloaded ${file}`, {
      description: `${lineCount} lines in ${log.length} steps, ${(blob.size / 1024).toFixed(1)} KB${running ? ". The job is still running, so the file ends where the log is now." : "."}`,
    })
  }

  const lineHref = (n: number) => `?tab=logs&job=${job.id}&line=${n}`

  return (
    <div
      data-slot="log-viewer"
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card",
        className
      )}
    >
      <KitMotion />
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b bg-muted/40 px-2 py-1.5">
        <InputGroup className="h-7 w-full bg-background sm:w-64">
          <InputGroupAddon>
            <SearchIcon className="size-3.5 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setMatchAt(0)
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                step(e.shiftKey ? -1 : 1)
              } else if (e.key === "Escape" && query) {
                e.stopPropagation()
                setQuery("")
              }
            }}
            placeholder="Search this log"
            aria-label="Search this log"
            className="font-mono text-xs"
            spellCheck={false}
          />
          <InputGroupAddon align="inline-end" className="gap-0.5">
            {query && (
              <>
                <span
                  aria-live="polite"
                  className={cn(
                    "px-1 font-mono text-2xs tabular-nums",
                    matches.length
                      ? "text-muted-foreground"
                      : "text-danger-text"
                  )}
                >
                  {matches.length
                    ? `${currentIndex + 1}/${matches.length}`
                    : "0 results"}
                </span>
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Previous match"
                  disabled={!matches.length}
                  onClick={() => step(-1)}
                >
                  <ChevronUpIcon />
                </InputGroupButton>
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Next match"
                  disabled={!matches.length}
                  onClick={() => step(1)}
                >
                  <ChevronDownIcon />
                </InputGroupButton>
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("")
                    searchRef.current?.focus()
                  }}
                >
                  <XIcon />
                </InputGroupButton>
              </>
            )}
          </InputGroupAddon>
        </InputGroup>

        {errorLines.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={jumpToFirstError}
            className="text-danger-text hover:bg-destructive/10 hover:text-danger-text"
          >
            <OctagonAlertIcon /> First error
            <span className="font-mono text-2xs tabular-nums opacity-80">
              {errorLines.length}
            </span>
          </Button>
        )}

        <div className="ml-auto flex items-center gap-0.5">
          {running && (
            <ToolbarButton
              label={follow ? "Following the tail" : "Follow the tail"}
              pressed={follow}
              onClick={() => setFollow((f) => !f)}
            >
              <ArrowDownToLineIcon />
            </ToolbarButton>
          )}
          <ToolbarButton
            label={timestamps ? "Hide timestamps" : "Show timestamps (UTC)"}
            pressed={timestamps}
            onClick={() => setTimestamps((t) => !t)}
          >
            <ClockIcon />
          </ToolbarButton>
          <ToolbarButton
            label={wrap ? "Do not wrap long lines" : "Wrap long lines"}
            pressed={wrap}
            onClick={() => setWrap((w) => !w)}
          >
            <WrapTextIcon />
          </ToolbarButton>
          <ToolbarButton
            label={allOpen ? "Collapse all steps" : "Expand all steps"}
            onClick={toggleAll}
            disabled={!lineCount}
          >
            {allOpen ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
          </ToolbarButton>
          <span aria-hidden className="mx-1 h-4 w-px bg-border" />
          <ToolbarButton
            label="Copy the whole log"
            disabled={!lineCount}
            onClick={() =>
              copyText(
                log
                  .flatMap((s) => s.lines)
                  .map((l) => l.text)
                  .join("\n"),
                "Log copied",
                `${lineCount} lines of ${job.name}`
              )
            }
          >
            <CopyIcon />
          </ToolbarButton>
          <ToolbarButton
            label="Download log"
            disabled={!lineCount}
            onClick={download}
          >
            <DownloadIcon />
          </ToolbarButton>
        </div>
      </div>

      {/* Body */}
      <div
        ref={boxRef}
        onScroll={onScroll}
        role="log"
        aria-label={`Log of ${job.name}`}
        aria-live="off"
        className="max-h-[min(70vh,44rem)] min-h-40 overflow-auto font-mono text-xs leading-5"
      >
        <div className={cn(!wrap && "w-max min-w-full")}>
          {log.map((s) => {
            const open = isOpen(s) && s.lines.length > 0
            const empty = s.lines.length === 0
            return (
              <section key={s.stepId} data-step={s.stepId}>
                <div
                  className={cn(
                    "group/step sticky top-0 z-10 flex items-center gap-1 border-b bg-card/95 pr-2 pl-1 backdrop-blur supports-backdrop-filter:bg-card/85",
                    s.status === "Failed" && "bg-destructive/5"
                  )}
                >
                  <button
                    type="button"
                    disabled={empty}
                    aria-expanded={open}
                    onClick={() =>
                      setOverrides((o) => ({ ...o, [s.stepId]: !open }))
                    }
                    className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-1 text-left font-sans text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3.5 shrink-0 text-muted-foreground transition-transform",
                        open && "rotate-90",
                        empty && "opacity-0"
                      )}
                      aria-hidden
                    />
                    <JobStatusIcon
                      status={s.status}
                      className="size-3.5 shrink-0"
                    />
                    <span
                      className={cn(
                        "truncate",
                        empty ? "text-muted-foreground" : "font-medium"
                      )}
                    >
                      {s.name}
                    </span>
                    {!empty && !open && (
                      <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
                        {s.lines.length} lines
                      </span>
                    )}
                  </button>
                  {!empty && (
                    <button
                      type="button"
                      aria-label={`Copy the output of ${s.name}`}
                      title="Copy step output"
                      onClick={() =>
                        copyText(
                          s.lines.map((l) => l.text).join("\n"),
                          "Step output copied",
                          `${s.name} · ${s.lines.length} lines`
                        )
                      }
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity outline-none group-hover/step:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 [@media(hover:none)]:opacity-100"
                    >
                      <CopyIcon className="size-3" />
                    </button>
                  )}
                  <span className="w-14 shrink-0 text-right font-mono text-2xs text-muted-foreground tabular-nums">
                    {s.status === "Skipped" || s.status === "Pending"
                      ? s.status.toLowerCase()
                      : formatSeconds(s.durationMs / 1000)}
                  </span>
                </div>
                {open && (
                  <ol className="border-b py-1">
                    {s.lines.map((l) => (
                      <LogRow
                        key={l.n}
                        line={l}
                        href={lineHref(l.n)}
                        selected={l.n === line}
                        timestamp={
                          timestamps ? clockLabel(startMs, l.offsetMs) : null
                        }
                        wrap={wrap}
                        query={query}
                        currentMatch={
                          current?.n === l.n ? current.k : undefined
                        }
                        onSelect={() =>
                          onLineChange(l.n === line ? undefined : l.n)
                        }
                      />
                    ))}
                  </ol>
                )}
              </section>
            )
          })}
          {running && (
            <div className="flex items-center gap-2 px-3 py-2 font-sans text-xs text-brand">
              <span
                aria-hidden
                className="cicd-breathe inline-block h-3.5 w-1.5 rounded-[1px] bg-brand"
              />
              Streaming · {formatSeconds(job.elapsedSec)} of about{" "}
              {formatSeconds(job.durationSec)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function LogRow({
  line,
  href,
  selected,
  timestamp,
  wrap,
  query,
  currentMatch,
  onSelect,
}: {
  line: LogLine
  href: string
  selected: boolean
  timestamp: string | null
  wrap: boolean
  query: string
  currentMatch?: number
  onSelect: () => void
}) {
  return (
    <li
      data-line={line.n}
      data-level={line.level}
      className={cn(
        "group/line relative flex items-start border-l-2 border-l-transparent pr-8 hover:bg-muted/50",
        levelRow[line.level],
        selected && "border-l-brand bg-brand/10 hover:bg-brand/15"
      )}
    >
      <a
        href={href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          e.preventDefault()
          onSelect()
        }}
        aria-label={`Line ${line.n}${selected ? ", selected" : ""}`}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "w-11 shrink-0 pr-3 text-right tabular-nums outline-none select-none hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline",
          selected ? "font-semibold text-brand" : "text-muted-foreground/70"
        )}
      >
        {line.n}
      </a>
      {timestamp && (
        <span className="w-24 shrink-0 text-muted-foreground/80 tabular-nums select-none">
          {timestamp}
        </span>
      )}
      <span
        className={cn(
          "min-w-0 flex-1",
          wrap ? "break-words whitespace-pre-wrap" : "whitespace-pre",
          levelText[line.level]
        )}
      >
        {line.level === "cmd" && (
          <span aria-hidden className="mr-1.5 text-brand select-none">
            $
          </span>
        )}
        <Highlighted text={line.text} query={query} current={currentMatch} />
      </span>
      <button
        type="button"
        aria-label={`Copy line ${line.n}`}
        title="Copy line"
        onClick={() => copyText(line.text, `Line ${line.n} copied`)}
        className="absolute top-0 right-1.5 inline-flex size-5 items-center justify-center rounded-md bg-card text-muted-foreground opacity-0 shadow-xs ring-1 ring-border outline-none group-hover/line:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <CopyIcon className="size-3" />
      </button>
    </li>
  )
}
