# Independent source-monitoring watchdog hosting (#739)

## Deployment boundary

The dedicated configuration `scripts/evidence/source-monitoring-watchdog.wrangler.jsonc` targets only `calendar-source-monitoring-watchdog`. It defaults to disabled. It does not register a public HTTP handler, routes, preview URLs, site assets, databases or service bindings. The annual cutover watchdog and root calendar website configuration remain unchanged. No deployment or activation is authorized by merging this configuration.

The proposed schedule is every 15 minutes (96 ticks per UTC day). This is independent of the twice-daily monitoring workflow and avoids the five-minute cadence of the time-critical annual cutover watchdog.

## Zero-additional-cost budget

| Resource | Worst-case configured use |
| --- | --- |
| Worker scheduled invocations | 96/day, 2,976/31-day month |
| GitHub GETs | 24/tick, 96/hour, 2,304/day |
| Healthchecks POSTs | 2/tick, 192/day |
| Total external subrequests | 26/tick, 2,496/day |
| New Healthchecks checks | 2 (health and heartbeat) |
| Source-site requests from watchdog | 0 |
| Repository writes from watchdog | 0 |
| Paid APIs or AI requests | 0 |

Cloudflare's published free-plan limits at review time include 50 external subrequests per invocation, 100,000 requests per day and 10 ms CPU per scheduled invocation. The configured external request ceiling is within the published limit; this is not a measurement of CPU consumption or account-wide headroom. GitHub requests are bounded, authenticated and read-only. Confirm the actual credential's rate-limit headroom including other account activity. Do not add a paid plan or a metered fallback if any limit fails.

References (reviewed 18 December 2026):
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/wrangler/commands/workers/

## Before any deployment

1. Verify account-wide free-plan headroom, including existing calendar and cutover workloads and two available Healthchecks checks. Review transition-only alert semantics: a changing reason during a continuous DOWN episode may not send a new email; never force artificial recovery pings.
2. Confirm the independent watchdog runtime bundles with Wrangler using the exact reviewed commit and dedicated configuration. Run only a dry-run first: `wrangler deploy --dry-run --config scripts/evidence/source-monitoring-watchdog.wrangler.jsonc`. Inspect the named target, bundling result and compatibility warnings. No root-config deploy.
3. Rehearse with isolated synthetic or explicitly reviewed read-only state and separate test check URLs. Record actual Worker CPU, wall time, subrequests, health/heartbeat acknowledgement and failure/recovery behavior. Test the largest realistic pilot state, not only empty journals; CPU and bundle compatibility are currently unverified.
4. Review that operational state in this public repository contains no secrets or personal/private data. Provision a separate repository-scoped Contents/Actions/Metadata read-only credential; code-level GET restrictions do not prove token scope.
5. Keep the committed default disabled. Actual arming requires separate owner approval after #989, verified free-tier capacity and hosted acceptance. Use separate source-monitoring Healthchecks checks and Worker secrets, never cutover check URLs or credentials. The independent expectation and activation timestamp must match the reviewed monitoring activation, not be inferred from the GitHub flag. Do not set any secrets or activation flags from this PR.

## Configuration names

- SOURCE_MONITORING_WATCHDOG_ENABLED: false by default.
- SOURCE_MONITORING_WATCHDOG_EXPECTED: calendar-source-monitoring-pilot.
- SOURCE_MONITORING_WATCHDOG_ARMED_AT: canonical UTC ISO timestamp of approved activation.
- SOURCE_MONITORING_WATCHDOG_READ_TOKEN: separate read-only secret.
- SOURCE_MONITORING_WATCHDOG_HEALTH_URL and SOURCE_MONITORING_WATCHDOG_HEARTBEAT_URL: separate secret ping URLs.

The suggested Healthchecks period is 15 minutes with a 15-minute grace; verify actual missed-signal detection before arming. The Worker logs only fixed status and sanitized failure, never raw external data or credential values. Do not deploy, create checks or provision credentials until the applicable isolated rehearsal is reviewed. No change to the annual cutover.
