# 2027 annual cutover: owner setup and operational runbook (draft)

Issue #38. **Do not arm yet.** This document describes the reviewed design, not proof of a successful production rehearsal. The calendar remains 2026 until a protected activation PR is merged inside the approved window.

## Owner prerequisites

1. Create a dedicated GitHub App installed only on this repository. Repository permissions: Contents read/write, Pull requests read/write, Actions read/write, Checks read, Metadata read. No administration or ruleset bypass permission. Do not use the ordinary workflow token or an administrator PAT as the release writer.
2. Set repository variable `CUTOVER_APP_CLIENT_ID`, repository secret `CUTOVER_APP_PRIVATE_KEY`, and variable `CUTOVER_APP_ACTOR_ID` (numeric bot user ID, independently confirm it against a real App-dispatched workflow actor; not the App ID). Run Annual cutover GitHub App preflight on main. Confirm the one-repository installation and protected required checks; conduct isolated write/PR/dispatch drills before arming.
3. Configure the owner-approved direct Resend sender, scoped sending key and inbox using secrets `CUTOVER_RESEND_TOKEN`, `CUTOVER_EMAIL_SENDER`, `CUTOVER_EMAIL_RECIPIENT`. The existing GitHub state branch stores immutable payloads, first-attempt reservations and acceptance receipts; the adapter reuses the exact provider key/body and blocks automatic sends after 23 hours of unresolved uncertainty. Receipt acceptance is not proof of inbox delivery. Confirm a real synthetic delivery before arming; no address is assumed. Independent watchdog delivery is configured separately.
4. Configure independent monitoring outside GitHub Actions, with read-only GitHub access and separately scheduled polling. Authenticate the exact execution workflow and state branch; exercise missed-run, cancellation, stalled-ledger, and unavailable-GitHub alerts. Test independent delivery, including outage of the primary transport. Production watchdog deployment and independent alert rehearsals are recorded in #801; verify the actual initialized ledger and workflow reads under #803 before arming.
5. Initialize the dedicated state branch only through a separately reviewed owner-approved procedure, with exactly the canonical newLedger() at cutover-state/2027.json. Never reset or reinitialize a branch after an execution attempt. Verify replay integrity and isolated write drills. This workflow deliberately does not initialize state.
6. Confirm the approved immutable postcode release and 2027 data, actual two-host baseline, successful candidate preview rehearsal, protected merge and rollback rehearsal, and independent email/watchdog evidence. Freeze unrelated main changes during activation and recovery; do not weaken any branch protection.

## Timing and operations

The workflow cutover-execution.yml requests midnight UTC January 1 and 15-minute catch-up ticks January 1–3. GitHub cron is best effort; the controller authorizes activation only from 2027-01-01T00:00Z to 2027-01-02T00:00Z. Scheduled execution stops after January 3, and later years are not authorized. Manual workflow_dispatch on main can reconcile a still-incomplete 2027 state, never activate outside the window. A single concurrency group serializes workflow executions; do not run an independent writer concurrently. A pending GitHub Actions run may be replaced by a newer tick; persisted state, rather than queued jobs, is authoritative.

Set CUTOVER_ARMED to calendar-2027 **only after owner review of all live evidence**. Leaving it absent or any other value skips execution. Removing the variable prevents future jobs but does not cancel an already running job; inspect its state before any manual mutation. Once started, cancellation can leave external side effects. Reconcile the recorded PR or verification reservation before attempting another write.

The controller verifies baseline, creates a narrow candidate, checks exact SHA and required workflows/preview, merges through the protected normal path and verifies both production hosts and privacy. If required verification remains incomplete after grace, it attempts a narrow rollback only when main still equals the recorded activation commit. If main moved, stop and escalate instead of overwriting unrelated changes. Rollback is verified against its actual new commit; never treat the previous baseline SHA as rollback evidence.

The state branch holds the replayable ledger, verification request reservations and content-addressed deployment evidence. A lost verification dispatch acknowledgement is recovered by correlation; absence of a run is not permission to repeat POST. Only a positively authenticated completed failed run permits a bounded second attempt. A timeout or missing run may need operator reconciliation. The runner's time budget is cooperative between steps; the job has a hard timeout and the watchdog must handle cancellation.

## Final acceptance checklist (not completed)

- [x] App installed, preflight and isolated write/dispatch/merge permissions proven (#798, #799).
- [ ] State branch initialization separately approved and confirmed.
- [ ] Exact live runtime read, durable journal recovery, both hosts and preview rehearsals.
- [x] Provider idempotency and real inbox delivery proven (#800); independent watchdog deployed and alert tested (#801). Temporary Resend test sender caveat and actual deployed watchdog reads remain #803 readiness gates.
- [ ] Injected premerge, single host, stale SHA, privacy, rollback, notification, duplicate/missed-run failures documented.
- [ ] Final protected-main review and explicit owner arming decision.

No automatic 2028 publication policy is established by this design.

## Owner setup order — actionable checklist

Do not enter secrets in chat, source files, issues or PR comments. Use the repository Settings → Secrets and variables → Actions UI.

| Setting | Location | Value |
| --- | --- | --- |
| CUTOVER_APP_CLIENT_ID | Variable | Dedicated App client ID |
| CUTOVER_APP_PRIVATE_KEY | Secret | Generated App private key PEM |
| CUTOVER_APP_ACTOR_ID | Variable | Verified numeric bot user ID, not App ID |
| CUTOVER_RESEND_TOKEN | Secret | Owner-approved Resend sending API key |
| CUTOVER_EMAIL_SENDER | Secret | Verified sender address |
| CUTOVER_EMAIL_RECIPIENT | Secret | Owner-selected inbox |
| CUTOVER_ARMED | Variable | **Leave absent** until explicit final approval |

- [x] Create and install dedicated App on the production repository only; grant the permissions above, with no bypass.
- [x] Configure App variables and private key, then run App preflight and the dedicated App rehearsal once the workflow is merged. Verify the artifacts and actor ID.
- [x] Choose an isolated protected merge rehearsal target. Review the procedure in annual-cutover-protected-merge-rehearsal.md; do not weaken production protections.
- [x] Choose actual email gateway/provider and independent watchdog host. Configure secrets, verify idempotency and real inbox delivery; test watchdog delivery when the primary transport is unavailable.
- [ ] Run isolated journal, verification and rollback rehearsals and review every outcome; do not initialize actual state until separately approved.
- [ ] Run manual state initialization with exact confirmation only after approval. Verify state branch and canonical revision zero, then prove the deployed watchdog actually reads it and the execution workflow before arming.
- [ ] Repeat live read/verification against final approved main, ensure both hosts and privacy pass, and review all issue #38 acceptance criteria.
- [ ] Only then set CUTOVER_ARMED to calendar-2027. No arming by CI or during drills.

Terminal notification payloads are reserved on the state branch before sending. Retries reuse the same stored payload and idempotency key. A failed verification artifact is diagnostic only; it is never authoritative proof. Existing 100% per-module thresholds for ledger/controller/store/integrity remain enforced; coverage collection includes all cutover JS modules, and additional gates should be based on measured results.

### Dedicated GitHub App: exact owner setup steps

1. Open https://github.com/settings/apps/new while signed into the account that owns the production repository. Choose an available App name (for example Greater London Calendar Cutover), and use the repository URL as its homepage. Disable the webhook Active checkbox; this App uses installation tokens from Actions and does not need a callback or user OAuth flow.
2. Select repository permissions Contents read/write, Pull requests read/write, Actions read/write, Checks read-only, Metadata read-only. Leave all other repository, organization and account permissions unset. Choose installation only on this account. Create the App.
3. In the App settings, use Install App, choose the owner account, and select only greater-london-markets-events-calendar. Confirm installation. Do not add the App to the production branch ruleset bypass list.
4. Copy the **Client ID** from the App settings (not App ID) to the repository Actions variable CUTOVER_APP_CLIENT_ID. Generate a private key and copy the entire PEM, including begin/end lines, directly into the Actions secret CUTOVER_APP_PRIVATE_KEY. Keep the downloaded PEM secure; never upload it to the repo or share it in chat.
5. Identify the actual App slug from its settings. From a trusted terminal, run `gh api 'users/ACTUAL-APP-SLUG%5Bbot%5D' --jq '{login,id,type}'` (replace the placeholder with the real slug). Confirm the returned login and Bot type, then put its numeric user id in CUTOVER_APP_ACTOR_ID. The App ID, client ID, installation ID and bot user ID are different. If the lookup is unavailable or ambiguous, stop and resolve the identity; the rehearsal independently validates the workflow actor.
6. Open https://github.com/SachinKainth/greater-london-markets-events-calendar/actions/workflows/cutover-app-preflight.yml and run on main. Then open https://github.com/SachinKainth/greater-london-markets-events-calendar/actions/workflows/cutover-app-rehearsal.yml and run on main. Leave CUTOVER_ARMED unset throughout. Share run links, not credentials. Check all artifacts and investigate failures before repeating any uncertain write.

Official references: [registering an App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app), [private keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps), [installation authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation), [user lookup API](https://docs.github.com/en/rest/users/users).

No new production installation, credentials, state branch, or arming variable is created by this documentation change. App preflight and the dedicated rehearsal passed under #798; protected merge passed under #799. Repeat only if required by changed configuration or final readiness evidence.

### Independent watchdog and delivery rehearsal

The deployed independent watchdog is the separate Cloudflare scheduled Worker `calendar-2027-cutover-watchdog`, using `scripts/ci/watchdog-production.wrangler.jsonc` and the reviewed production entry point. It runs every five minutes, outside GitHub Actions, with no public HTTP endpoint or repository write access. Keep sandbox `calendar-2027-cutover-watchdog-sandbox` and its checks separate. The owner approved Healthchecks.io transition-only delivery in #801 (comment 7697249986); no extra incident gateway or durable receipt store is required for this one-off cutover.

| Cloudflare binding | Purpose |
| --- | --- |
| CUTOVER_WATCHDOG_EXPECTED | calendar-2027; independent expectation, not authority to arm |
| CUTOVER_WATCHDOG_DELIVERY_MODE | approved-transition-only |
| CUTOVER_WATCHDOG_READ_TOKEN | Separate repository-scoped read-only Contents/Actions/Metadata credential |
| CUTOVER_WATCHDOG_HEALTH_URL | Secret UUID-based production health ping URL |
| CUTOVER_WATCHDOG_HEARTBEAT_URL | Secret distinct UUID-based production heartbeat ping URL |

Both production checks use a five-minute period and five-minute grace, with owner email notifications. Never give the watchdog write access or the release App key. Never manually ping production checks to manufacture readiness evidence. A successful pre-window tick (`not-due no-alert`) does not prove GitHub reads work. After separately approved state initialization, verify actual deployed ledger and workflow reads, runtime CPU and credential expiry through January 4 under #803. A health signal reports assessment; heartbeat acknowledges completed health delivery. Missing heartbeat or health signal triggers external timeout notification. Continuous DOWN suppresses repeated notifications, including potentially changed reasons while still DOWN; examine ledger, workflow and safe Worker logs. No automatic redispatch or mutation by the watchdog.

Independent watchdog deadlines (UTC): January 1 00:00 expected start, 30-minute start grace, 45-minute ledger progress threshold, January 2 00:00 activation expiry, January 4 00:00 nonterminal completion escalation. These are evaluated on scheduled ticks and do not extend authorization to activate. Keep the monitor running until the terminal outcome is confirmed or the owner resolves the incident. For a missed/failed signal, inspect the production Worker scheduled outcome and allowlisted exception message, then both Healthchecks histories; never log or share tokens or ping URLs. Record a reviewed commit and actual Worker version for any redeployment. The independent delivery path was rehearsed with injected failures; #801 records 18/18 sandbox results, nine DOWN and nine UP emails without duplicates, and successful production scheduled execution. Actual upstream outages were not induced.

For primary email, configure the three direct Resend secrets above, then manually trigger `cutover-email-rehearsal.yml` on main while unarmed. Enter exactly `send-cutover-test-email` only after approving the sender and inbox. The workflow creates a unique orphan branch `ops/cutover-email-drill-<run-id>`, never the real state branch. It deliberately drops a successful provider response, retries the exact request and verifies the same provider message ID, then constructs a fresh transport and journal and proves no third POST is attempted. It retains the synthetic receipt branch for review. A rerun of the same workflow run is refused; after an uncertain outcome, check the provider and inbox before initiating any new run. The owner confirms exactly one email arrived and records the observation without exposing an address. No real delivery is established by unit tests or provider acceptance alone.

The #801 live sandbox rehearsal exercised missed run, invalid ledger, cancellation, failed workflow, stalled state, unconfirmed notification, simulated GitHub outage and injected secondary delivery outage. See #801 comments 7691958668, 7692651255 and 7719628426 for recorded evidence and the accepted transition-only limitation. The temporary primary sender onboarding@resend.dev remains an owner-approved testing-domain caveat under #803/#830; confirm suitability before arming. Do not rerun a live email drill unnecessarily.
