# Test Insights

What the test results of every run say when you read them together: which tests fail without a code change, whether coverage holds its threshold, and where test time goes.

The page is for engineers who own a suite and for the platform team trying to keep pipelines fast and trustworthy.

## Where to find it

- Sidebar: CI/CD > Test Insights.
- Route: `/cicd/tests`.
- Query parameters: `?tab=flaky|coverage|performance` (default `flaky`), `?test=<tst-id>` opens the flaky-test sheet, `?repo=<repo-id>` selects the coverage repository, `?pipeline=<pl-id>` selects the performance pipeline, `?q=` seeds the search.
- Files: route `app/(app)/cicd/tests/page.tsx` (with `loading.tsx`), UI `features/cicd/tests/*`, data `lib/data/cicd-tests.ts` and `lib/data/cicd-test-catalog.ts`.

## What is on the page

### Stat cards

| Card | Value |
| --- | --- |
| Pass rate, 7d | Passed tests over executed tests |
| Flaky tests gating | Flaky tests that can still fail a run (not quarantined, not fixed) |
| Time lost to flakes, 30d | Runner time spent re-running jobs because of a flaky test |
| Coverage above threshold | Repositories meeting their coverage threshold |
| Slowest suite | The pipeline with the longest test time; links to the Performance tab |

### Flaky tab

A retry-burden bar by pipeline, then a table of flaky tests with the outcome strip (oldest on the left: passed, failed, passed on retry, skipped under quarantine), flake rate, last failure, pipeline and an inline owner picker. The sheet shows the outcome history, the rolling flake trend, a failure sample and the affected runs.

### Coverage tab

Repositories ranked by headroom over their threshold, and the selected repository's coverage trend drawn against its threshold line.

### Performance tab

Suite duration per pipeline, where test time goes, and the slowest tests.

## What to check

- **Flaky tests gating.** Each one can fail a healthy change. Either fix it, or quarantine it with an owner so it stops blocking while it is repaired.
- **The owner column.** A flaky test whose owner has moved teams stays flaky; reassign it from the row.
- **Time lost to flakes.** It is paid in runner minutes and in people waiting; compare it with the Runners spend.
- **Coverage tab, repositories close to the line.** The coverage gate on Controls blocks when a repository drops below its threshold.
- **Performance tab before raising a timeout.** A timeout failure on Runs links here; the slowest tests are usually the cause.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Quarantine | Row menu, sheet | Confirmation dialog; the test still runs but no longer fails a job. The gating count and time lost recount |
| Return to gating | Row menu, sheet | Clears the quarantine |
| Mark fixed | Row menu | Removes the test from the list, with an undo in the toast |
| Assign owner | Owner cell | Inline picker; updates the row |

All of these append `cicd.test.*` audit events.

## Reading the data

- **Flake rate** is computed over the last 30 executions of the test, the ones the outcome strip draws.
- **Outcome strip** cells: green passed, red failed, notched amber passed on a retry, grey stub skipped under quarantine.
- **Time lost to flakes** is derived as one retried test job per affected run, for tests that still gate.
- **Coverage** is line coverage per repository with a per-repository threshold.

## How the data gets here

`lib/data/cicd-test-catalog.ts` holds a test profile per pipeline and the catalogue of flaky and regressed tests; `lib/data/cicd-tests.ts` derives suites, 17 flaky tests with their outcome histories, coverage trends and daily totals. Run-level test results (`testSummaryFor`) come from the same catalogue, so the test a run failed on is the test listed here.

To wire a backend: ingest JUnit or equivalent reports per run, compute flakiness as fail-then-pass within one commit, and read coverage from your coverage service.

## Related pages

- [Runs](runs.md): a run's Tests tab links to the flaky test; the Flaky tab links to runs that failed in the `Flaky test` category.
- [Controls](controls.md): the coverage gate.
- [Pipelines](pipelines.md): the pipeline that owns a suite.
