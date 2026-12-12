# Independent cutover monitoring: minimal architecture review (#801)

Owner direction: prefer the least infrastructure satisfying #38 and #801. No service is provisioned by this document and no requirement is waived.

## What managed heartbeat monitoring can and cannot prove

Healthchecks.io accepts start/success/fail signals and detects missing expected signals outside GitHub. Use a cron check in Europe/London initialized and tested before 1 January; the expected start is midnight, with a 30-minute grace. A success signal for a separate completion check must mean the required terminal verification and notification are confirmed, not merely a green Actions job. A missing signal must alert independently even when GitHub cannot run any code. Test setup timing: a newly created check must be active before the expected event, not waiting indefinitely for the first ping. Review annual recurrence and explicitly pause after the release is resolved.

Heartbeat-only monitoring cannot inspect a ledger, authenticate an Actions run, distinguish a cancellation from a GitHub outage, or report an independently observed stalled revision. A single completion deadline also cannot enforce the existing 45-minute no-progress rule during a multi-batch recovery. Repeated start pings must never reset a stalled-progress deadline. Healthchecks.io notifications are state transitions, not durable per-reason alert receipts. Do not mark #801 passed using heartbeat alone.

## Smallest candidate retaining independent diagnostics

If heartbeat-only cannot meet the existing requirements (as above), evaluate one independently scheduled read-only worker, not a full AWS stack. Since the primary email proposal is now direct Resend, a separate Cloudflare scheduled Worker with Node compatibility is a potential host, with Healthchecks.io as a separate failure/absence notification service. It must have no binding or write access to the production calendar Worker and no release App credentials. A Cloudflare outage should still be detected externally by missing worker pings. Confirm runtime compatibility, secret handling, cost, cadence and owner approval before deployment.

Reuse the existing assessCutoverWatchdog policy and read-only repository readers. Use separate managed checks for scheduler/worker heartbeat and cutover failure state; send only sanitized signals. A failure-state check must not be reset green by a mere successful polling tick; worker heartbeat success means the tick executed and its alert signal was acknowledged, never that release succeeded. Investigate whether managed alert transitions meet the existing reason-specific deduplication and recovery criteria. If not, retain a small durable receipt mechanism or obtain explicit owner approval of the precise tradeoff; do not silently discard the original acceptance criteria. Managed monitoring must alert independently of GitHub and Resend and when the worker itself cannot send its alert. No monitoring URL or token may appear in logs, reports, source or public GitHub state.

## Evidence matrix

| Required scenario | Heartbeat-only | Independent read-only poll + managed alert |
| --- | --- | --- |
| Missed schedule or GitHub outage | Missing signal; cannot distinguish cause | Missing run or API unavailable; worker outage separately detected |
| Cancelled/failed workflow | Missing completion or explicit fail if code runs | Actual authenticated run status |
| Invalid/missing ledger | Explicit fail only if GitHub code runs | Independently read and validate |
| Stalled ledger | Coarse deadline only | Revision/time policy |
| Terminal notification unconfirmed | Missing completion or explicit fail | Independent ledger state |
| Primary email unavailable | Independent managed alert | Independent managed alert |
| Secondary signal endpoint unavailable | No new ping; prior active check eventually alerts | Worker heartbeat also absent; test actual delivery |
| Per-reason deduplication | Not equivalent | Unproven; test and resolve before acceptance |

## Next actions

1. Select and activate sandbox managed checks; verify actual inbox alerts for missing ping, explicit fail, and recovery, including check activation and grace.
2. Verify existing read-only modules on candidate external runtime. Use synthetic fixtures before any production state read.
3. Demonstrate all required scenarios, independent alert receipt and deduplication; record live evidence without secrets. Keep production unarmed.
4. If requirements are not met, report exact gaps before choosing further infrastructure or asking owner to approve a narrower requirement.

References: https://healthchecks.io/docs/configuring_checks/ ; https://healthchecks.io/docs/measuring_script_run_time/ ; https://healthchecks.io/docs/faq/ . Provider-specific hosting proposal is not yet approved or implemented.
