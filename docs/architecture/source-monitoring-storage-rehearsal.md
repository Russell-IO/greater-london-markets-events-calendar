# Hosted source-monitoring storage rehearsal (#739)

The manual **Source monitoring storage rehearsal** workflow is isolated from live source monitoring. It uses the actual GitHub CAS adapter and creates a new orphan branch named `ops/source-monitoring-storage-drill-<run>-<attempt>` containing only seven operational journal documents. It never updates main, production state, the annual cutover, canonical evidence or a prior drill branch. It performs no source website requests, provider sends or watchdog pings.

## Preconditions

- Review the exact merged main SHA, account-wide free-tier headroom, repository permissions, and Cloudflare branch/build exclusions for the complete `ops/source-monitoring-storage-drill-*` prefix. GitHub Pages deployment is main-only. External build exclusions still require independent confirmation; the branch name alone is not proof.
- Only after that review set the repository variable `SOURCE_MONITORING_DRILL_DEPLOY_EXCLUDED=true`. Leave live source monitoring disabled. This variable does not enable monitoring.
- Dispatch the workflow on main with `approve_isolated_drill=true`. The temporary job token has Contents write access; the guarded adapter restricts writes to creation and mutation of the exact synthetic drill branch. No production secret is supplied.

## Expected evidence

The runner verifies all seven initial journals, exclusive lease acquisition, rejection of a second owner, a single charged synthetic request even after deliberately discarding the successful remote PUT acknowledgement, rejection of stale CAS without another write, confirmed lease release, and exact final revision counts. The simulated lost acknowledgement is not a genuine GitHub outage. No actual source request is made.

The log contains a sanitized JSON report with the workflow commit, unique branch and initial commit, passed checks, request/write counts and final snapshot digest. Retain the branch and report for review; do not reset or reuse a failed drill branch. Inspect any failure before another attempt. The workflow caps total GitHub calls at 100 and writes at 12. No scheduled executions, metered services, paid upgrades or production recovery are authorized.

Hosted verification, real interrupted-worker recovery, hosted watchdog resource consumption, alert delivery and account-wide capacity remain separate acceptance gates. Local fixture tests do not establish live runtime acceptance.
