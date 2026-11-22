# Pipelines

The definition of how each repository is built, tested, evaluated and deployed: stages and jobs, what triggers a run, the variables it gets, and how healthy it has been. This is where you start a run by hand, pause a pipeline, change its configuration or create a new one from a template.

The page is for engineers who own a repository's pipeline and the platform team that keeps the fleet of pipelines healthy.

## Where to find it

- Sidebar: CI/CD > Pipelines. Quick create ("New" in the header, and the command menu) has a Pipeline entry.
- Routes:
  - `/cicd/pipelines`, the list.
  - `/cicd/pipelines/<pl-id>`, the pipeline record (for example `pl-support-triage-ci`). Pipelines created in the session take one of eight reserved ids (`pl-new-01` to `pl-new-08`) so their page exists in a static export.
- Query parameters on the list: `?view=grid` (table is the default; phones always get cards), `?new=1` opens the create sheet, `?q=` seeds the search, `?health=`, `?kind=`, `?repo=`, `?owner=` preselect facets (comma separated).
- Query parameters on the record: `?tab=overview|runs|config|triggers|variables|settings`, `?job=<job id>` (job detail on Overview, job editor on Configuration), `?mode=yaml` on Configuration.
- Files: routes `app/(app)/cicd/pipelines/page.tsx` and `[id]/page.tsx` (each with `loading.tsx`), UI `features/cicd/pipelines/*` and `features/cicd/pipelines/record/*`, data `lib/data/cicd-core.ts`.

## What is on the page

### Stat cards (list)

| Card | Value | Hint |
| --- | --- | --- |
| Pipelines | Count | Enabled and paused |
| In flight | Runs queued, running or waiting; links to Runs | Split by state |
| Success rate, 7d | Succeeded over finished runs, with the change against the previous 7 days | |
| Median duration, 7d | With the change against the previous 7 days | |
| Need attention | Failing plus degraded pipelines | Split |

### List

Search (`/` focuses it), facets for Health, Kind, Repository and Owner, and a table or grid toggle. Each row shows the last run's status, name with repository and kind, health badge, stage dots of the last run, the run history strip, success rate, median duration, trigger icons, owner, a Run button (Resume when paused) and an overflow menu.

### Run dialog

Branch picker, version picker for CD pipelines, variable overrides with secrets masked, skip cache and dry run, a compact graph of what will run on that ref, and a warning when the concurrency policy will cancel a run already in flight. The Runs page header opens the same dialog after you pick a pipeline.

### New pipeline sheet

Five templates, repository, name, triggers, a live stage graph and a YAML preview. Create adds the pipeline to the store and opens its record.

### Pipeline record

- **Overview:** the definition graph with a selectable job and a detail panel, a bottleneck callout derived from run data with one suggestion, job time by stage, slowest and most-failing jobs, recent runs and a health aside.
- **Runs:** history with status, branch and trigger facets.
- **Configuration:** Visual or YAML. Edits go to a draft that drives the graph, the stage columns and the YAML together; changed lines are marked and a sticky bar leads to a review dialog before saving.
- **Triggers:** a switch and settings per kind (push, pull request, tag, schedule, manual, upstream), a cron description with the next five runs, when each last fired, and runs by trigger.
- **Variables:** add, edit and delete; secret references are masked; inherited values link to Controls.
- **Settings:** general, concurrency, limits and cache, retention, notifications and a danger zone.

## What to check

- **Need attention card.** Open Failing pipelines first; a failing CI on the default branch means the next CD run ships untested code or does not ship at all.
- **History strip.** Alternating red and green is flakiness, a run of red is a real break. Compare with Test Insights before retrying.
- **Bottleneck callout on the record.** If the longest stage is an approval gate, the fix is on Environments (protection rules), not in the pipeline.
- **Paused pipelines.** Each carries a reason; a pipeline paused for weeks is an unowned repository.
- **Concurrency.** A deploy pipeline should queue or cancel superseded runs, never run two deployments at once.

## Actions

| Action | Where | What it does in this template |
| --- | --- | --- |
| Run | Row, record header | Opens the run dialog, then `startRun`. The toast offers `View run` |
| Pause / Resume | Row menu, record | Pause asks for a reason in a confirmation dialog; the engine refuses to start a paused pipeline |
| New pipeline | Toolbar, quick create | Adds a pipeline built from a template. Limited to eight per session, with the reason shown when the limit is reached |
| Save configuration | Configuration tab | Review dialog listing the changes and the line diff, then the definition is saved and an audit event appended |
| Edit triggers, variables, settings | Record tabs | Saved to the pipeline store with a toast and an audit event |
| Delete | Settings, danger zone | Confirmation dialog; disabled while runs are in flight |

Local-only behaviour to know about: the engine does not fire triggers on its own, so only manual dispatch starts runs. Run timeout, notification routing and pull request options are kept in a small client store (`extras-store.ts`) because the `Pipeline` type has no fields for them. Skip cache and dry run are passed to the run as variables (`CI_SKIP_CACHE`, `DRY_RUN`). The visual editor adds ten job kinds; deploy, publish, verify and plan are left out because they need environment or artifact wiring, and jobs cannot move between stages.

## Reading the data

- **Health** (`pipelineStats` in `lib/data/cicd-metrics.ts`): `Paused` when disabled, `No runs` when it has none, `Failing` after three consecutive failed runs or a 7-day success rate under 60%, `Degraded` when the latest finished run failed or the 7-day rate is under 85%, otherwise `Healthy`. Lists that sort by health use `pipelineHealthRank` (worst first).
- **Kind:** CI, CD, Eval, Release, Scheduled.
- **YAML** is generated from the definition by `pipelineYaml` and highlighted by a small local tokenizer on semantic tokens, so it follows the theme and can mark changed lines.

## How the data gets here

`lib/data/cicd-core.ts` holds repositories and pipelines (`Pipeline` with stages, jobs, triggers, variables, concurrency). `pipelineStats` in `lib/data/cicd-metrics.ts` computes health, success rate and durations from a run list, so the cards recount from `runStore`. Templates live in `features/cicd/pipelines/templates.ts`; `features/cicd/pipelines/pipelines.test.ts` pins that every template builds a valid graph for every repository.

To wire a backend: return `Pipeline` from your CI provider's workflow or pipeline API and replace the `pipelineStore` mutations in `features/cicd/pipelines/actions.ts` with API calls.

## Related pages

- [Runs](runs.md): every run of a pipeline; the In flight card links there.
- [Controls](controls.md): branch protection for the repository, inherited secrets and variables.
- [Environments](environments.md): where deploy jobs ship to.
- [Runners](runners.md): the pool a job's `runs-on` label resolves to.
