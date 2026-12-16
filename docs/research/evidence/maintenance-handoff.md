# Evidence-first maintenance and integration handoff (#726)

This is a researcher runbook, not an automated research service. Canonical evidence remains in the existing versioned ledgers; the reports generate views from them. The public calendar is a selected-value projection. No cutover or deployment configuration belongs in a research PR.

## Before changing an event

1. Query the exact event or staged candidate key with `node scripts/evidence/report.js --event KEY`. Inspect the historical 2026 section, frozen 2027 history, later reviews and shared metadata separately; a matching ID does not prove an edition is equivalent. Query exact URLs with `--source URL` to find prior attempts and alternate claims. Do not create a new identity just because a name or URL changed.
2. Check the current outstanding published worklist with `node scripts/evidence/publishedClaimReport.js --outstanding-csv`, the historical inventory with `node scripts/evidence/historicalGapReport.js --json`, and source/field gaps with `node scripts/evidence/auditReport.js --csv field-gaps`. Reuse verified, unchanged evidence within its scope; investigate only missing, changed, disputed or due-for-review claims. A URL-only reference is not a consultation.
3. Append an observation with exact retrieved URL, publisher/role, consultation date and precision, outcome, locator and short factual extract. Keep failed attempts separate from successful retrieval. Associate the actual source facts with the correct event and year/date/rule. Do not use an inaccessible page or old-year schedule to establish a new edition.
4. Append scoped claims and preserve alternative values; document a selected/unknown/held decision and its rationale and review trigger. For an unchanged exact published claim key, follow the existing published-verification README's reviewHistory procedure; preserve earlier observations. For a changed key, retain the prior value/review explicitly and reconcile the new claim; the current audit only implements a specific retirement mechanism for non-operative exclusions, not arbitrary historical-key retirement.
5. Submit a bounded evidence-linked publication PR only where supported. Run the normal build/test/lint and applicable metadata provenance gates; validate exact date scopes, public eligibility and unknown prices. Never infer closures or certify every projected normal occurrence. No historical record may be overwritten simply to make a report green.

## Integration handoff

| Consumer | Existing interface | Responsibility still outside #726 |
| --- | --- | --- |
| #39 annual preparation | Exact event/source history, prior-year scoped records, annual metadata gate | Real future-year store/read/write orchestration and automated annual preparation. Do not put actual 2028 evidence into the frozen 2027 baseline. |
| #49 source monitoring | `node scripts/evidence/publishedClaimReport.js --monitoring-handoff` | Scheduling, retrieval, notification and review of changes; generated handoff is not an active monitor. |
| #42 discovery | Event/candidate histories, historical gap report, original staging and held records | Discover missing events and reconcile aliases/negative findings; never auto-publish a lead. |
| #43 validation | Existing schema/annual metadata gates and published claim audit | Scope/value checks are structural, not independent external verification. |
| #40/#59-style publishing | Evidence-first bounded PR and exact published-claim keys | Review supported changes before publication, preserve superseded history. |

## Lifecycle validation

The regression fixtures demonstrate unchanged same-year metadata needs no duplicate evidence; changed or next-year dated/rule metadata cannot be certified by the previous year's record. Synthetic mid-year and future-year observations reuse an event/source identity while preserving the old observations and a failed source attempt. The failed unlinked attempt is visible in source history, not attributed to an event by inference. These are in-memory fixture demonstrations and annual-gate checks, not actual 2028 research or a production rollover. Existing frozen reports are 2027-specific; generalized persisted future-year evidence and arbitrary changed-key history need explicit follow-up rather than retroactive changes to the frozen store.

Pending #48 research and migration: #856–#860, #863–#866. Their completion must not be inferred from this runbook or passing tests.
