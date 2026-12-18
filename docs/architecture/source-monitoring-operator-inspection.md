# Source-monitoring operator inspection (#739)

This tool is read-only. It does not initialize operational state, change a journal, release a lease, reconcile a notification, publish evidence, create a PR, send mail or authorize recovery. The annual cutover is not involved.

## One command for inspection

Use a clean, reviewed checkout and Node.js 24 with locked dependencies installed. Set these environment variables in the local shell (never commit them or paste secrets into chat):

- `SOURCE_MONITORING_OPERATOR_READ_TOKEN`: a separate repository-scoped Contents/Actions/Metadata read-only credential.
- `SOURCE_MONITORING_OPERATOR_TARGET`: explicitly `production` or the exact isolated branch `ops/source-monitoring-storage-drill-<run>-<attempt>`. Missing branches fail closed; no implicit production fallback.
- `SOURCE_MONITORING_OPERATOR_REQUIRED_CHECKS_JSON`: independently reviewed required check names as a JSON array, needed only for proposal inspection modes.

Run `node scripts/evidence/inspect-source-monitoring.js status` first. The command prints a bounded JSON inspection report, including the target and number of GitHub reads. A failure prints a generic error and exits nonzero.

| Mode | Purpose |
| --- | --- |
| status | Inventory all seven operational journals and unresolved conditions. |
| worker | Verify the exact held worker attempt has stopped, then recheck journal identities. |
| interrupted | Inspect interrupted run outcomes against pending and canonical evidence. |
| pending-rebase | Inspect a stale pending buffer and construct a reviewable rebase plan. |
| abandoned | Inspect an abandoned publication against independently verified PR facts. |
| lost-submission | Inspect an existing PR whose submission checkpoint was lost. |

Replace `status` with one specific mode only when its prerequisites apply. The detailed publication/evidence modes may need many GitHub reads; do not run in a recurring loop. The hard ceiling is 3,500 GETs per invocation, not a claim that this many requests are currently affordable within the credential's rate limit. The initial status inspection uses 14 reads. All requests are limited to a fixed repository, exact selected journal branch and allowlisted inspection endpoints. No other provider or source website is contacted.

## Recovery boundary

Retain the sanitized report and independently review its evidence. A matching snapshot or plan digest is not authorization. Stop scheduled/manual monitoring, independently confirm worker termination and exclude other operators before any separately approved recovery. Actual recovery commands and hosted rehearsal are separate work; this command does not perform them. Do not edit journal JSON manually or fabricate approval evidence. Review account-wide free-tier capacity and actual runtime behavior before enabling the pilot. No live activation or annual cutover changes.
