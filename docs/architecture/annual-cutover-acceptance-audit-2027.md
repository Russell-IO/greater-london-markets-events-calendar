# Issue #38 acceptance audit — 12 December 2026

Status: **not ready to arm**. This is a gap audit, not a production release authorization.

| Acceptance area | Evidence/status | Remaining |
| --- | --- | --- |
| Calendar selection and pinned postcode gate | Pure planner, protected narrow candidate writer, ledger and recovery controller merged. | Actual dedicated App candidate PR/merge permission rehearsal, both host preview checks. |
| Exact main reads | Real runtime rehearsal run 49004370666, artifact 16629587111, SHA-256 4036e4c9181c648f2d5d9501fd79388583ff0b2eae8f9f954baabad8cff9fb08. 2026 gate disabled, 626 target individual events. | Repeat against final approved main. |
| State persistence | Storage integration drill run 48995972118 passed six checks with normal workflow token. | Dedicated App drill and durable journal live exercise; owner-confirmed create-only state initialization. |
| Scheduled execution | PR #694 implements 2027-only explicit arming, catch-up and serialization; integrated simulated rehearsals passed prior CI. | Merge dependencies, run disarmed workflow, inspect exact current main; test recovery boundaries. |
| Post-deployment verification and rollback | Exact workflow dispatch, artifact integrity, Cloudflare discovery and recovery controller merged. | Real protected path rehearsal without changing production configuration; test stale/partial deployment and evidence freshness. |
| Detailed terminal reporting | Immutable evidence store merged; PR #695 adds readback and enrichment. | Integrate reader into execution; ensure deterministic retry payload and evidence for failed baseline even without a recorded baseline SHA. |
| Owner email | Provider-neutral idempotency contract and notifier merged. | Select and implement real provider/gateway, confirm actual inbox delivery and duplicate prevention. |
| Independent watchdog | Decision logic, GitHub reader and tick merged. | Independent hosting and credentials, separate delivery path, test outages and missed schedule. |
| Documentation | Draft runbook PR #694. | Update with actual rehearsal results, owner setup steps and recovery decisions. |
| Arming | No authorization given. | Explicit owner review after all outstanding live evidence is obtained. |

## Additional release-safety gaps found

- Verification workflow retries: distinguish confirmed failed runs from uncertain dispatches. Existing two-attempt cap is a policy choice; ensure it can fit within grace and hard job timeouts. No automatic replacement of uncertain runs.
- A successful production workflow currently provides normalized two-host evidence together. If one host fails, the adapter can lose partial diagnostic detail; recover authenticated failed-run artifacts for reporting without authorizing success.
- State initialization and App rehearsal workflows must merge only after their dependencies. Manual initialization is an owner action; never invoke it as part of CI.
- Email gateway acceptance is not inbox delivery. Separate watchdog availability and failure of the primary email transport must be tested.
- A rehearsal with simulated adapters is not proof of live protected App merge authorization. Use an isolated, protected rehearsal target or equivalent owner-reviewed safe experiment; never merge a test candidate into production main.
- Final acceptance must reconcile the actual protection rules, App actor identity, Cloudflare preview, exact artifacts, terminal evidence, and all external configuration. No future-year publication assumption.

Do not mark these gaps complete until there is recorded evidence. Issue #38 stays open.
