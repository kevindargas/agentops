import { rmSync } from "node:fs"
import { join } from "node:path"

/** Clears the per-test raw findings so a run never reports stale data. */
export default function globalSetup() {
  rmSync(join(process.cwd(), "e2e/report/raw"), {
    recursive: true,
    force: true,
  })
}
