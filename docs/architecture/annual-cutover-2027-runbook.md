# 2027 annual cutover: owner setup and operational runbook (draft)

Issue #38. **Do not arm yet.** This document describes the reviewed design, not proof of a successful production rehearsal. The calendar remains 2026 until a protected activation PR is merged inside the approved window.

## Owner prerequisites

1. Create a dedicated GitHub App installed only on this repository. Repository permissions: Contents read/write, Pull requests read/write, Actions read/write, Checks read, Metadata read. No administration or ruleset bypass permission. Do not use the ordinary workflow token or an administrator PAT as the release writer.
2. Set repository variable `CUTOVER_APP_CLIENT_ID`, repository secret `CUTOVER_APP_PRIVATE_KEY`, and variable `CUTOVER_APP_ACTOR_ID` (numeric bot user ID, independently confirm it against a real App-dispatched workflow actor; not the App ID). Run Annual cutover GitHub App preflight on main. Confirm the one-repository installation and protected required checks; conduct isolated write/PR/dispatch drills before arming.
3. Configure the owner-approved direct Resend sender, scoped sending key and inbox using secrets `CUTOVER_RESEND_TOKEN`, `CUTOVER_EMAIL_SENDER`, `CUTOVER_EMAIL_RECIPIENT`. The existing GitHub state branch stores immutable payloads, first-attempt reservations and acceptance receipts; the adapter reuses the exact provider key/body and blocks automatic sends after 23 hours of unresolved uncertainty. Receipt acceptance is not proof of inbox delivery. Confirm a real synthetic delivery before arming; no address is assumed. Independent watchdog delivery is configured separately.
4. Configure independent monitoring outside GitHub Actions, with read-only GitHub access and separately scheduled polling. Authenticate the exact execution workflow and state branch; exercise missed-run, cancellation, stalled-ledger, and unavailable-GitHub alerts. Test independent delivery, including outage of the primary transport. External deployment remains outstanding.
5. Initialize the dedicated state branch only through a separately reviewed owner-approved procedure, with exactly the canonical newLedger() at cutover-state/2027.json. Never reset or reinitialize a branch after an execution attempt. Verify replay integrity and isolated write drills. This workflow deliberately does not initialize state.
6. Confirm the approved immutable postcode release and 2027 data, actual two-host baseline, successful candidate preview rehearsal, protected merge and rollback rehearsal, and independent email/watchdog evidence. Freeze unrelated main changes during activation and recovery; do not weaken any branch protection.

## Timing and operations

The workflow cutover-execution.yml requests midnight UTC January 1 and 15-minute catch-up ticks January 1–3. GitHub cron is best effort; the controller authorizes activation only from 2027-01-01T00:00Z to 2027-01-02T00:00Z. Scheduled execution stops after January 3, and later years are not authorized. Manual workflow_dispatch on main can reconcile a still-incomplete 2027 state, never activate outside the window. A single concurrency group serializes workflow executions; do not run an independent writer concurrently. A pending GitHub Actions run may be replaced by a newer tick; persisted state, rather than queued jobs, is authoritative.

Set CUTOVER_ARMED to calendar-2027 **only after owner review of all live evidence**. Leaving it absent or any other value skips execution. Removing the variable prevents future jobs but does not cancel an already running job; inspect its state before any manual mutation. Once started, cancellation can leave external side effects. Reconcile the recorded PR or verification reservation before attempting another write.

The controller verifies baseline, creates a narrow candidate, checks exact SHA and required workflows/preview, merges through the protected normal path and verifies both production hosts and privacy. If required verification remains incomplete after grace, it attempts a narrow rollback only when main still equals the recorded activation commit. If main moved, stop and escalate instead of overwriting unrelated changes. Rollback is verified against its actual new commit; never treat the previous baseline SHA as rollback evidence.

The state branch holds the replayable ledger, verification request reservations and content-addressed deployment evidence. A lost verification dispatch acknowledgement is recovered by correlation; absence of a run is not permission to repeat POST. Only a positively authenticated completed failed run permits a bounded second attempt. A timeout or missing run may need operator reconciliation. The runner's time budget is cooperative between steps; the job has a hard timeout and the watchdog must handle cancellation.

## Final acceptance checklist (not completed)

- [ ] App installed, preflight and isolated write/dispatch/merge permissions proven.
- [ ] State branch initialization separately approved and confirmed.
- [ ] Exact live runtime read, durable journal recovery, both hosts and preview rehearsals.
- [ ] Provider idempotency and real inbox delivery proven; independent watchdog deployed and alert tested.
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

- [ ] Create and install dedicated App on the production repository only; grant the permissions above, with no bypass.
- [ ] Configure App variables and private key, then run App preflight and the dedicated App rehearsal once the workflow is merged. Verify the artifacts and actor ID.
- [ ] Choose an isolated protected merge rehearsal target. Review the procedure in annual-cutover-protected-merge-rehearsal.md; do not weaken production protections.
- [ ] Choose actual email gateway/provider and independent watchdog host. Configure secrets, verify idempotency and real inbox delivery; test watchdog delivery when the primary transport is unavailable.
- [ ] Run isolated journal, verification and rollback rehearsals and review every outcome; do not initialize actual state until separately approved.
- [ ] Run manual state initialization with exact confirmation only after approval. Verify state branch and canonical revision zero.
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

No new production installation, credentials, state branch, or arming variable is created by this documentation change. App preflight and the dedicated rehearsal are the next owner-driven live gates, not the final arming decision.

### Independent watchdog and delivery rehearsal

The independent watchdog entry point is `node scripts/ci/run-independent-cutover-watchdog.mjs` on an **external** Node 24 host, running a reviewed, pinned checkout of the final release code. Do not schedule it through the same GitHub Actions service it monitors. The host must have a separate scheduler, process-failure alerting, and delivery credentials/service that remain usable if the primary email gateway or GitHub is unavailable. A five-minute tick is the proposed cadence; review cost and hosting with the owner. Keep it running through the approved cutover and recovery until the terminal outcome is confirmed, or the owner explicitly resolves the incident.

Set environment values in the external host's secret/settings facility:

| Name | Purpose |
| --- | --- |
| CUTOVER_WATCHDOG_EXPECTED | calendar-2027; independent release expectation, not authority to arm GitHub |
| CUTOVER_WATCHDOG_READ_TOKEN | Separate, repository-scoped read-only Contents/Actions/Metadata access |
| CUTOVER_WATCHDOG_EMAIL_ENDPOINT | Independent HTTPS delivery gateway |
| CUTOVER_WATCHDOG_EMAIL_TOKEN | Independent gateway credential |
| CUTOVER_WATCHDOG_EMAIL_RECIPIENT | Owner-approved inbox |

Never give the watchdog write access or the release App's private key. It reads the ledger and recent authenticated execution runs and sends stable, identical alert messages for each deterministic reason/key. It never dispatches a workflow, opens a PR, initializes state or changes arming. An absent GitHub arming variable can result in no progress rather than an explicit not-armed reason because the watchdog expectation is intentionally independent. Two-hour run lookback bounds pagination; no recent run may produce a missed-run alert even if an earlier run existed. Review the history when investigating an alert. If the gateway is unavailable, the process exits nonzero: the external host must alert through its own failure channel rather than relying on the failed gateway. Validate this before arming.

The original gateway-based rehearsal below is legacy and cannot prove direct Resend delivery. Do not run it for the new transport. A separately guarded direct-provider rehearsal on isolated state is required before arming.

For legacy gateway email, use the manually triggered workflow `cutover-email-rehearsal.yml` on main while unarmed. Enter exactly `send-cutover-test-email` only after approving the gateway and inbox. It sends two identical requests with one synthetic idempotency key and reports gateway acceptance, not actual inbox delivery. The owner checks that exactly one message arrived and records the run link and observation (without posting an email address or private content). A failed or uncertain result requires investigation before another test; a new run creates a new synthetic key. An actual provider/gateway must implement persistent deduplication and the documented acknowledgement contract; no provider has been chosen or deployed by this code.

Exercise the independent watchdog outside GitHub Actions with synthetic ledger and run evidence before the live schedule: missed run, invalid ledger, cancellation, failed workflow, stalled state, unconfirmed notification, GitHub API outage and secondary delivery outage. Confirm stable alert deduplication and independent receipt. The automated integration tests use fake transports, not live delivery. Record actual provider/host, permissions, test evidence and recovery/escalation steps before approving release.
