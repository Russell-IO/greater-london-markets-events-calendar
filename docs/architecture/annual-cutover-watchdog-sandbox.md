# Isolated watchdog runtime sandbox (#801)

Owner approved a separate Cloudflare scheduled Worker with Healthchecks.io on 13 December 2026. Earlier owner-operated Healthchecks sandbox demonstrated explicit failure, missing heartbeat and recovery emails, with no additional failure email observed after duplicate pings. It was deleted. No monitoring secret is recorded here.

## Scope

This sandbox tests the actual watchdog policy and managed signal adapter in the Workers runtime. It uses synthetic ledger/run fixtures only. No GitHub credential is needed. It does not inspect or write the live cutover ledger, enable cutover, or publish calendar assets. It is a separate named Worker, with no public HTTP handler, routes, assets, service bindings or preview URLs. Root Wrangler configuration and production build commands are unchanged.

Use only dedicated temporary Healthchecks checks for heartbeat and sandbox health, never production check URLs. Configure simple period five minutes and suitable grace (e.g. five minutes); activate by observing successful scheduled pings. Supply the two URLs as Worker secrets, never source, command arguments, issue comments or logs. Names: CUTOVER_WATCHDOG_HEARTBEAT_URL and CUTOVER_WATCHDOG_HEALTH_URL. No release App or Resend credentials.

The dedicated configuration is scripts/ci/watchdog-sandbox.wrangler.jsonc. Before deploying, review exact merged commit and explicit Worker name. Run Wrangler dry-run first using the dedicated configuration, not root config. The operator must authenticate to the intended Cloudflare account. Deploy only after reviewing dry-run output and confirming the isolated Worker target. No GitHub-connected automatic deployments for this sandbox. Record the reviewed SHA, Worker version, cron invocation outcomes, CPU and wall times from the dashboard and actual alert observations. No claim of free-plan feasibility until actual execution is observed.

## Synthetic scenarios

The non-secret CUTOVER_WATCHDOG_SANDBOX_SCENARIO selects observing, missed, cancelled, failed, invalid, stalled, notification-unconfirmed or github-unavailable. Default observing sends healthy health and heartbeat signals; other scenarios send sanitized failure and healthy heartbeat. Between different synthetic failures, reset sandbox health to observing and verify recovery before the next case. For delivery outage, use a separate deliberately invalid/deleted sandbox health check and prove heartbeat absence (never reuse real production URLs). Pause/delete the sandbox checks and remove the sandbox Worker once reviewed evidence is retained.

The sandbox is not the final independent watchdog. Reason-specific alerts, revision-level deduplication, independent expected-start/completion semantics, live read-only GitHub token validation, production deployment and full runtime acceptance remain open. Do not claim #801 closed from sandbox tests alone. No arming.

Provider references: https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/ ; https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/workers/wrangler/configuration/ ; https://healthchecks.io/docs/configuring_checks/ .
