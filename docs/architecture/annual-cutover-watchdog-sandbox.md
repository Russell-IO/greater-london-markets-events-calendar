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

## Automated local integration runner

From a clean reviewed checkout with Wrangler authenticated, run from PowerShell:

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/ci/run-watchdog-sandbox.ps1

The policy override applies only to this child process. Enter the project **read-only** management API key at the masked local prompt (Project Settings > API keys). Do not paste it into chat. Existing two sandbox checks must have exact names Calendar Watchdog Sandbox Heartbeat and Calendar Watchdog Sandbox Health, each with period and grace 5 minutes. Do not manually ping them, run concurrent deployments or close the window during execution. The runner makes only GET management requests to Healthchecks.io, deploys the fixed sandbox configuration with allowlisted scenario variables, checks fresh ping timestamps and status, observes an additional failure tick and recorded transition count, and injects a 503 signal failure without changing secrets. It attempts to restore observing in a finally block after any ordinary error. If interrupted or restoration fails, manually redeploy observing. It uses real five-minute cron ticks and may take many ticks; no interaction between scenarios is required. The injected outage is not a real provider outage. The read-only API cannot verify email delivery or per-ping contents, and the report does not claim CPU measurement or actual inbox delivery. Collect representative email receipts and CPU evidence separately. Report contains only allowlisted scenario names, states, timestamps, counts and reviewed commit; no provider keys, URLs, account identifiers or raw response bodies. JSON report is printed and saved to the local temporary directory. Do not publish it automatically.

## Production-facing read composition (not deployed)

`cutoverProductionManagedWatchdog.js` composes the validated ledger reader and authenticated execution-run reader with the managed signal adapter. The repository transport permits only GET requests to the fixed 2027 state file and execution workflow runs endpoints, rejects redirects, and exposes no writer. GitHub authorization is not forwarded to the Healthchecks transport. Use a separate repository-scoped credential with Contents/Actions/Metadata read-only permissions; code-level GET restriction is defense in depth, not evidence of credential scope. `CUTOVER_WATCHDOG_EXPECTED=calendar-2027` expresses an independent expectation and never arms the release. Production scheduling, check URLs, actual credential scope/read access, reason/revision alert deduplication, completion semantics and runtime acceptance remain separate gates. Before the cutover window, a not-due policy result is not proof that GitHub reads succeeded. No Worker deployment configuration is introduced by this change.
