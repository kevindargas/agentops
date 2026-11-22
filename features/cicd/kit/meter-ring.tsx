import { cn } from "cn"

import type { Tone } from "@/components/shared/status-badge"

import { toneStroke } from "./tones"

/**
 * Tone for a 0 to 100 score where higher is better: green at or above `good`,
 * amber at or above `warn`, red below. Defaults: 90 and 75.
 */
export function scoreTone(value: number, good = 90, warn = 75): Tone {
  return value >= good ? "success" : value >= warn ? "warning" : "danger"
}

export interface MeterRingProps {
  value: number
  /** Scale maximum. Default 100. */
  max?: number
  /** Arc colour. Default `scoreTone(value / max * 100)`. */
  tone?: Tone
  /** Outer diameter in px. Default 64. Use 36 to 44 inline, 96+ as a hero. */
  size?: number
  /** Ring thickness in px. Default scales with `size`. */
  thickness?: number
  /**
   * Marker on the ring at this value (a coverage threshold, a target). Drawn
   * as a short tick across the track.
   */
  target?: number
  /** Centre content. Defaults to the rounded value. */
  children?: React.ReactNode
  /** Small caption under the centre value, e.g. "/ 100" or "%". */
  caption?: string
  /** Accessible name, e.g. "Compliance posture". */
  label: string
  className?: string
}

/**
 * Radial meter for a single score: compliance posture, coverage, pass rate,
 * pool utilisation. One number, one arc; do not use it to compare several
 * values (use `SegmentBar` or a bar chart). The centre value is real text, so
 * it scales with the theme and is selectable.
 */
export function MeterRing({
  value,
  max = 100,
  tone,
  size = 64,
  thickness,
  target,
  children,
  caption,
  label,
  className,
}: MeterRingProps) {
  const ratio = Math.min(1, Math.max(0, max > 0 ? value / max : 0))
  const stroke = thickness ?? Math.min(8, Math.max(4, Math.round(size / 12)))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const t = tone ?? scoreTone(ratio * 100)
  const targetRatio =
    target === undefined ? undefined : Math.min(1, Math.max(0, target / max))
  const angle = targetRatio === undefined ? 0 : targetRatio * 2 * Math.PI
  const big = size >= 88

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(value * 10) / 10}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        className
      )}
      style={{ width: size, height: size }}
    >
      <svg
        aria-hidden
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90"
        fill="none"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          className="stroke-muted"
        />
        {ratio > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - ratio)}
            className={cn(
              "transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none",
              toneStroke[t]
            )}
          />
        )}
        {targetRatio !== undefined && (
          <line
            x1={size / 2 + (r - stroke / 2 - 1.5) * Math.cos(angle)}
            y1={size / 2 + (r - stroke / 2 - 1.5) * Math.sin(angle)}
            x2={size / 2 + (r + stroke / 2 + 1.5) * Math.cos(angle)}
            y2={size / 2 + (r + stroke / 2 + 1.5) * Math.sin(angle)}
            strokeWidth={1.5}
            strokeLinecap="round"
            className="stroke-foreground"
          />
        )}
      </svg>
      <span className="relative flex flex-col items-center leading-none">
        <span
          className={cn(
            "font-semibold tracking-tight tabular-nums",
            big ? "text-2xl" : size >= 56 ? "text-base" : "text-xs"
          )}
        >
          {children ?? Math.round(value)}
        </span>
        {caption && size >= 56 && (
          <span
            className={cn(
              "text-muted-foreground",
              big ? "mt-1 text-2xs" : "mt-0.5 text-3xs"
            )}
          >
            {caption}
          </span>
        )}
      </span>
    </div>
  )
}
