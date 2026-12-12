# 2027 annual cutover: owner setup and operational runbook (draft)

Issue #38. **Do not arm yet.** This document describes the reviewed design, not proof of a successful production rehearsal. The calendar remains 2026 until a protected activation PR is merged inside the approved window.

## Owner prerequisites

1. Create a dedicated GitHub App installed only on this repository. Repository permissions: Contents read/write, Pull requests read/write, Actions read/write, Checks read, Metadata read. No administration or ruleset bypass permission. Do not use the ordinary workflow token or an administrator PAT as the release writer.
2. Set repository variable `CUTOVER_APP_CLIENT_ID`, repository secret `CUTOVER_APP_PRIVATE_KEY`, and variable `CUTOVER_APP_ACTOR_ID` (numeric bot user ID, independently confirm it against a real App-dispatched workflow actor; not the App ID). Run Annual cutover GitHub App preflight on main. Confirm the one-repository installation and protected required checks; conduct isolated write/PR/dispatch drills before arming.
3. Select an email gateway and independent watchdog host with the owner. Set `CUTOVER_EMAIL_ENDPOINT` (HTTPS gateway URL), secret `CUTOVER_EMAIL_TOKEN`, secret `CUTOVER_EMAIL_RECIPIENT`. The gateway must implement POST JSON {key,to,subject,text} with Idempotency-Key and return {accepted:true,key}; acceptance is not proof of inbox delivery. It must durably deduplicate across retries, including lost acknowledgements, for the lifetime of this cutover. Confirm a real test message reaches the owner. No provider or address is assumed.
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
