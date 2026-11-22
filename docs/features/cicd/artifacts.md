# Artifacts

The registry of what the pipelines publish: container images, model bundles, Helm charts and packages, each with its signature, build provenance, software bill of materials and vulnerability findings, and where it is deployed. This is the supply-chain view: can we prove where this build came from, and is what runs in production safe.

The page is for security and platform engineers, and for whoever is about to promote a build and wants to know what is in it.

## Where to find it

- Sidebar: CI/CD > Artifacts.
- Route: `/cicd/artifacts`.
- Query parameters: `?artifact=<art-id>` opens the artifact sheet and `?view=overview|vulnerabilities|sbom|usage` selects its tab, `?env=<env-id>` filters the registry to what that environment runs, `?repo=<repo-id>` filters to one repository, `?q=` seeds the search, `?panel=retention` opens the retention editor.
- Files: route `app/(app)/cicd/artifacts/page.tsx` (with `loading.tsx`), UI `features/cicd/artifacts/*`, data `lib/data/cicd-runs.ts`.

## What is on the page

### Stat cards

| Card | Value | Hint |
| --- | --- | --- |
| Artifacts | Count in the registry | Distinct images and packages, how many are running |
| Storage used | Total size | What the retention policy could reclaim |
| Unsigned | Artifacts without a valid signature | How many of them run somewhere, how many are below SLSA 2 |
| Critical + high, running | Open critical and high findings in artifacts that are deployed | Split and artifact count |
| Retention cleanup | Artifacts past the retention policy | Opens the retention editor |

### Runtime exposure

One tile per environment with the open findings in what it runs right now, a severity bar and the artifact count. Selecting a tile filters the registry to that environment (`?env=`). Locked and frozen environments carry their icon.

### Registry table

Name with registry path and size, version with tags and digest (copy), signature and SLSA level, open findings as a severity bar, the environments it runs in, and the run that built it. Facets: Type, Repository, Channel, Trust, Findings, Running in. Size and pulls are hidden columns.

### Artifact sheet

- **Overview:** a six-stop provenance chain (commit, run, build, signature, scan, deployed), each with a verdict and a link out, and tag management (add, move, remove).
- **Findings:** vulnerabilities by severity with the fixed version where one exists, a fix-available filter, accept risk with a reason and an expiry, and reopen.
- **SBOM:** licence breakdown, flagged licences and a component search.
- **Usage:** environments running it, pulls per day and deployment history.

### Retention editor

Rules per artifact type (keep the newest N, keep for N days) with a live preview of what would be removed and how much storage is reclaimed, then a confirmed cleanup.

## What to check

- **Critical + high, running.** A finding in a deployed artifact is the one to act on; a finding in an old build nobody runs is not. Use the exposure tiles to see which environment carries it.
- **Unsigned, and the SLSA level.** An unsigned image in production means the signature gate is not enforcing for that tier; see Controls.
- **Provenance chain before promoting.** Every stop should be green. A red "scan" stop with an accepted risk should show who accepted it and until when.
- **Accepted risks.** Each has an expiry; an acceptance without a fix planned is debt.
- **Flagged licences on the SBOM tab** before a release that changes dependencies.
- **Retention cleanup** when storage grows; deployed artifacts are never removed by a cleanup.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Quarantine | Row menu, sheet | Confirmation dialog with a required reason; sets `quarantined` on the artifact. The engine's deployment check refuses a quarantined artifact, so the promote pre-flight on Environments fails on it immediately |
| Release from quarantine | Row menu, sheet | Clears the flag |
| Delete | Row menu, sheet | Confirmation dialog; disabled with the reason when the artifact is deployed |
| Add, move, remove tag | Sheet, Overview | Updates the artifact's tags |
| Accept risk / Reopen | Sheet, Findings | Accept takes a reason and an expiry; the open count, severity bar and stat cards recount |
| Edit retention, run cleanup | Retention editor | Saves the policy; cleanup removes what the preview listed after a confirmation |
| Copy digest | Table, sheet | Real clipboard write |

All of these append `cicd.artifact.*` audit events. Local-only behaviour to know about: the risk-acceptance reason and expiry, the retention policy and pulls per day are kept in small session stores or derived, because the domain types have no fields for them; the SBOM lists the direct components the seed carries and says how many there are in total.

## Reading the data

- **Type:** Container image, Model bundle, Helm chart, npm package, Python wheel.
- **Trust:** `Signed` with a SLSA level from 0 to 3, or `Unsigned`.
- **Severity:** Critical, High, Medium, Low. "Open" excludes accepted risks.
- **Quarantined** artifacts cannot be deployed until released.

## How the data gets here

`lib/data/cicd-runs.ts` derives 104 artifacts from the seeded runs, so every artifact names the run and commit that built it. Vulnerabilities, SBOM components and pull counts are generated per artifact from a seeded generator; the selection uses a Fisher-Yates shuffle so the server and the browser produce the same list. Runs started in the session publish new artifacts through the engine.

To wire a backend: read artifacts from your registry (digest, tags, size), signatures and attestations from Sigstore or your signing service, findings from your scanner, and the SBOM from the attestation; replace the store mutations in `features/cicd/artifacts/actions.ts`.

## Related pages

- [Environments](environments.md): the pre-flight that reads quarantine, signature, provenance and findings.
- [Controls](controls.md): the gates for critical vulnerabilities, signed artifacts, provenance and licences; links from the sheet open the gate.
- [Runs](runs.md): the run that built an artifact.
