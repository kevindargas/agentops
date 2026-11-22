import { formatDurationMs } from "@/lib/format"

/** Seconds to "48s", "4m 12s", "1h 05m". Negative values clamp to 0. */
export function formatSeconds(seconds: number) {
  return formatDurationMs(Math.max(0, seconds) * 1000)
}

/** First seven characters of a commit sha. */
export function shortSha(sha: string) {
  return sha.slice(0, 7)
}

/** `sha256:9f2c4a1b…b41a` for a long digest; short strings pass through. */
export function shortDigest(digest: string) {
  const [algo, hex] = digest.includes(":") ? digest.split(":") : ["", digest]
  if (!hex || hex.length <= 16) return digest
  return `${algo ? `${algo}:` : ""}${hex.slice(0, 8)}…${hex.slice(-4)}`
}

/** Milliseconds in a day. */
export const DAY_MS = 86_400_000
