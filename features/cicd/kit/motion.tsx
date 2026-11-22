/**
 * Keyframes the kit needs that Tailwind does not ship. Rendered as a hoisted,
 * de-duplicated `<style>` (React 19 `href` + `precedence`), so any number of
 * kit components can include it and the rules land in `<head>` once.
 *
 * - `.cicd-flow`: marching dashes on a connector that feeds a running job.
 * - `.cicd-sheen`: slow light sweep across a running segment or bar.
 * - `.cicd-breathe`: gentle opacity pulse for in-flight marks.
 *
 * All three stop under `prefers-reduced-motion: reduce`.
 */
const css = `
@keyframes cicd-flow { to { stroke-dashoffset: -18; } }
@keyframes cicd-sheen { from { background-position: 180% 0; } to { background-position: -80% 0; } }
@keyframes cicd-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
.cicd-flow { stroke-dasharray: 5 4; animation: cicd-flow 1.1s linear infinite; }
.cicd-sheen {
  background-image: linear-gradient(100deg, transparent 30%, color-mix(in oklch, var(--background) 55%, transparent) 50%, transparent 70%);
  background-size: 220% 100%;
  background-repeat: no-repeat;
  animation: cicd-sheen 1.8s ease-in-out infinite;
}
.cicd-breathe { animation: cicd-breathe 1.8s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .cicd-flow, .cicd-sheen, .cicd-breathe { animation: none; }
  .cicd-sheen { background-image: none; }
}
`

/**
 * Mount once inside any kit component that uses `.cicd-flow`, `.cicd-sheen`
 * or `.cicd-breathe`. Page builders only need it when they use those classes
 * directly on their own elements.
 */
export function KitMotion() {
  return (
    <style href="cicd-kit-motion" precedence="medium">
      {css}
    </style>
  )
}
