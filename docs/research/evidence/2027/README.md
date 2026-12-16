# 2027 source evidence database (issue #48)

Canonical structured JSON, partitioned by historical batch and curated event group. **The archive migration is not a new verification exercise.** Some earlier source assertions were overstated; all imported records are historical-reported-unreviewed until field-level review. Do not treat archive links, historical tracker "verified" labels, CI, indexed text, or the presence of a URL as fresh source confirmation.

## Snapshot and layout

- `inventory.json`: all 328 scheduled production IDs (622 explicit date/ID pairs and 161 normal rules), 324 staged candidate keys and their recorded dispositions, exact archived schedule/override data, crosswalks, and nine baseline follow-ups. All identities link to evidence files. Link coverage is **not field-level attribution**.
- `archive-index.json`: pinned commit and Git blob SHA for each original research/verification artifact and relevant tests. Resolve source references at the recorded commit, not whatever a mutable website shows today.
- `legacy-batches/`: six deterministic imports of all 51 structured verification manifests. The `records` layer preserves exact historical raw objects and JSON pointers; source observations, field candidates and decisions are derived from those records. Historic assertions are not recertified.
- `markdown-verification-index.json` and `markdown-research-index.json`: original headings, line/column URL locators for eight notes and five large Markdown documents. A link is a lead, not a retrieval result.
- `curated/`: field-level evidence and editorial decisions, split by independent event groups. The first pilot covers Crook Log, Giant London Flea, Judy's Blackheath, Canary Wharf Winter Lights and Seven Sisters. Future batches append distinct IDs; never remove a conflicting or superseded claim.
- `scripts/evidence/legacyImport.js`: reproducible pure migration.
- `scripts/evidence/report.js`: generated query and CSV export, no second hand-maintained source of truth.

## Schema v1

Stable identity: candidate key from frozen staging register, production ID from the calendar, venue ID and organisation ID in curated records. Crosswalk can be one-to-many (e.g. Canopy or Imagine) or no production ID for held candidates. Do not merge events merely because they share venues. Add aliases explicitly in future curated records.

Source identity is `source:<exact URL>`. The original consulted URL is retained; distinct query strings and redirect targets are not silently conflated. Classifications can be scoped to what the organisation can establish (e.g. official location, primary event, official holiday calendar). Unknown types remain unclassified. Use source links as leads until an observation establishes facts. The report deduplicates URL identities; contradictory metadata is retained as classifications, not silently overwritten.

Observation: stable ID, source ID (null only if the historical URL is missing), subject keys/IDs where explicit, recorded retrieval outcome, consultation value and precision, basis (record or enclosing manifest), timezone only if recorded, locator, publication date if known, and archive pointer. Imported observation ID is deterministic by archive filename and JSON pointer. Keep failed/stale/blocked retrievals and scope. No invented timestamp, page copy or redirect.

Claim: stable ID, candidate/production scope, field, raw value, normalized value where justified, relationship (supports, contradicts, qualifies, does-not-establish). Imported legacy claims use not-assessed and reviewRequired; a narrative extract is explicitly unclassified, not a verified field. Preserve multi-date session scopes, normal recurrence, exception dates and actual edition dates. An unknown price is not free, and seller/trade fees are not visitor fees. Retain currency, tier, mandatory fee and eligibility separately. Historical evidence references are pinned file plus JSON pointer or line range; record-level attribution does not prove which of several URLs supports a field. In the pilot, source attribution is qualified as historical-note or historical-record.

Decision: stable ID, event/field/scope, selected value or unknown/held, references to all supporting and contradictory claims, rationale, decision date if recorded, migration date separately, next review trigger, and verification state. Historical references are automatically resolved only when an exact unique local observation ID exists; ambiguous numeric indices, URL refs or missing IDs remain raw and unresolved. Curated decisions reconstruct previously recorded selections and do not manufacture historical timestamps. Subsequent corrections should add a superseding decision ID and preserve the earlier record. Source monitoring (#49), publication state and evidence retrieval are distinct.

## Review workflow and gates

1. Freeze production inventory and archive references.
2. Import all recoverable historical JSON records and index historical notes; retain original records even if malformed or contradictory.
3. For each event, retrieve its existing archive history, extract field-level claims, resolve precise source links and classify authority/recency. Review gaps and source-attribution uncertainties, especially current published date, venue, eligibility, hours and admission.
4. Only re-open sources for missing, stale, contradictory or materially uncertain claims. Record the actual access date/precision and outcome, even failures. Use no new claims from uninspected search snippets.
5. Append reviewed decisions and supporting/conflicting claims. Mark held/unknown with next review trigger. A claim may support several dates but never promote a recurrence to confirmed dates.
6. Run coverage checks against every 2027 ID, explicit occurrence, normal rule and candidate; CI verifies integrity but not source truth. Future changes require corresponding evidence and inventory updates, retaining earlier snapshots. Integrate with #40/#42/#43/#49/#39. The hosted preview (#37) remains after completion of this database issue.

## Generated reports

Run from the repository root:

```sh
node scripts/evidence/report.js
node scripts/evidence/report.js --event crook-log
node scripts/evidence/report.js --event crookLogAntiques
node scripts/evidence/report.js --csv coverage > coverage.csv
node scripts/evidence/report.js --csv sources > sources.csv
node scripts/evidence/report.js --csv observations > observations.csv
node scripts/evidence/report.js --csv claims > claims.csv
node scripts/evidence/report.js --csv decisions > decisions.csv
```

The event query lists explicitly linked records separately from archive-only evidence paths. CSV output is generated, not canonical, and spreadsheet formula-leading values are guarded.

## Initial checkpoint and remaining work

Identity inventory and archive index are complete for the frozen snapshot. Structured archive import: 51/51 manifests, 1,423 raw record objects, 932 historical observations, 1,484 imported claim candidates, 457 historical decisions; 1,103 claims are unclassified narrative/fields and 13 decision reference tokens remain unresolved. Five curated pilot candidates, 34 claims and 27 decisions. Imported source identities: 606 distinct URLs before pilot-only declarations. These counts do not equal confirmed facts. Markdown link index: 13 documents, 3,660 URL occurrences. Original archives remain unchanged.

Next: disjoint event/category batches to classify every relevant field, reconcile source/decision references, extract evidence from Markdown and any superseded Git history, add venue/organiser and source classifications, cover all selected and held claims, and close material source gaps. Track field-level coverage per event and occurrence; do not close #48 based on archive import alone. Do not regenerate or erase historical records when a source changes. The first pilot is not exhaustive certification, and source recertification and the full year rollover demonstration remain outstanding.

## Second checkpoint — four historical curation batches

Specialist fairs (4 IDs), January exhibitions (6), Judy's editions (9 IDs including one additional identity) and normal market pilot (23) have separate curated records. In total 47 scheduled IDs / 46 original candidates have curated claims, with 309 claims and 301 decisions including the original five pilots. 77 explicit occurrences have a selected date decision and 23 normal rules have a selected recurrence decision. These are historical decisions, not certification or full field coverage. Normal-market borough values from earlier editorial records are marked as such; individual source attribution and unknown public access/price remain review tasks. Source references are checked against pinned original archive paths and pointers. Admission options preserve scope, missing prices and unresolved fee qualifications. Previous raw imports remain unchanged.

Use `node scripts/evidence/report.js --csv occurrences` and `node scripts/evidence/report.js --csv rules` to see per-occurrence and per-rule field statuses (selected, unknown, held, mixed-review, missing). These reports do not count archive links as decisions, nor count a selected historical value as newly verified.

## Third checkpoint — six recurring-market curation batches

The six 2 December verification groups add 84 scheduled IDs and 84 staged candidates, 544 field-level claims and 514 decisions. Cumulative: 131 production IDs and 130 staged candidates have curated claims (853 claims, 815 decisions); 107 of 161 normal rules have selected recurrence decisions. The 77 explicit occurrences with date decisions are unchanged. Each market's weekday map was compared against the frozen calendar; monthly ordinals are preserved separately. Selected values reconstruct historical records and do not imply a fresh source check. Ealing temporary relocation, competing visitor/trader hours, dealer-only admission, source failures, seasonal unknowns and non-visitor charges are retained. The borough staging labels in these six groups are explicitly unknown as independent source attributions; public eligibility and precise venue gaps remain visible. Archive links and partial curation are not complete field coverage. No calendar changes.

## Fourth checkpoint — eight dated-event evidence groups

Eight partitions cover 70 staged candidates across 69 production IDs (the Motorsport/Car Culture shared programme remains one scheduled identity). Adds 691 claims and 550 editorial decisions, including 169 unique selected date/ID pairs. Cumulative 200 production IDs, 200 staged candidates, 1,544 curated claims and 1,365 decisions; 246/622 dated occurrences have a selected date decision and 107/161 normal rules have a selected recurrence decision. Historical source attributions and original editorial references are preserved; source-record associations may cover a group rather than one atomic fact. Where a display contains access instructions rather than actual hours, hours are unknown, and edition-specific venue overrides do not inherit conflicting series venue scope. Unknown tariffs, member-only days, old-year details and conflicts remain explicit. All calendar data and archived records unchanged; no fresh source certification. Remaining precise source attribution, geography, unclassified raw records, unresolved candidate and baseline review, and complete field coverage are outstanding.

## Fifth checkpoint — all recurring patterns accounted for

Seven further partitions add 441 claims and 397 decisions for 53 additional production identities (and a correction to Seven Sisters). All 161 normal rules have a recorded disposition: 160 selected historical recurrence decisions and Food St held pending independent 2027 support. Five additional explicit dates receive date decisions, including three Chiswick car boot editions, Surbiton and Maltby reopening. Combined with the dated groups, the expected cumulative coverage is 253 production IDs, 246 staged candidates, 1,985 curated claims, 1,762 decisions and 251/622 selected date decisions; the regression suite checks these counts. This is historical decision coverage, not fresh or full-field verification. Venue, borough, admission, public-access and exceptions gaps remain explicit. Next: remaining dated events, held candidates, and full-field gap review. No calendar changes.

## Sixth checkpoint — baseline fairs

Four independent partitions curate 13 baseline-only production IDs across 94 existing date/ID pairs, adding 114 historical claims and 101 decisions. 72 selected historical dates and 22 explicit date holds distinguish event envelopes and access from actual public dates. Preserve British Art Fair's conflicting range, Open Art Show's artist-facing evidence, Affordable Art Fair preview uncertainty, Treasure House paid preview, stale hours, indexed Local Makers evidence and tariff nuances. Combined expected curated coverage: 266 production IDs, 246 staged candidates, 2099 claims, 1863 decisions, 323/622 selected date decisions. All fields with missing evidence remain explicit; no calendar changes and no fresh source certification.

## Final targeted review checkpoint — 5 December 2026

The archive is frozen; new reviews are append-only. The final review gate checks the 505 material selected-field slots (490 corroborated, 15 disputed with explicit editorial dispositions), all 120 residual slots (100 borough and 20 other conflicts), and four newly evidenced admission proposals. The borough comparisons preserve one cross-boundary qualification. This checkpoint is **review coverage, not universal factual confirmation**. CI checks exact links and scopes, not independent website retrieval.

Run `node scripts/evidence/integratedEvidenceReport.js --require-reviewed` for the gate, or add `--json` for the underlying worklist. The strict test locks the frozen checkpoint; future snapshots must version rather than silently overwrite this baseline. The original unknown/held queue (1,825 fields) remains accessible, alongside unresolved current disagreements, qualified price proposals and residual findings. Historic source metadata and URL-only gaps are not fabricated; later consultations must be appended with their actual dates and outcomes.

Before treating a proposed change as published, make a separate evidence-linked data PR. Prioritise held or disputed visitor dates, hours, access and admission; check the organiser before publication, preserve alternative claims, and distinguish seasonal/exception schedules from recurring rules. Unknown is not free, closed, or disproved. Source-level monitoring and year-rollover automation are separate integrations (#49, #39, #40, #42, #43). The 2027 hosted preview (#37) must not change the active production year. Full claim-level verification and end-to-end year-rollover demonstration are not established by this checkpoint.

## Unified history and maintenance handoff

The existing event report now includes explicitly linked subsequent observations and reviews alongside the original archive and curated decisions. Source history includes all recorded later attempts for the exact URL, including failed or unlinked attempts; it does not infer event-level attribution. Export later observations, reviews and links separately from the frozen historical CSVs.

```sh
node scripts/evidence/report.js --event mcmLondonComicCon
node scripts/evidence/report.js --event londonFilmFair
node scripts/evidence/report.js --source https://www.mcmcomiccon.com/
node scripts/evidence/report.js --later-csv observations
node scripts/evidence/report.js --later-csv reviews
node scripts/evidence/report.js --later-csv source-links
node scripts/evidence/integratedEvidenceReport.js --require-reviewed
```

For an in-year change, look up the event and source history, check only material gaps or changed sources, append a dated observation (including access failure), scope a claim to the affected edition or rule, and record a review/decision with rationale and next trigger. Publish separately only when the evidence supports the change. The frozen 2027 gate is not a mandate to rewrite history; future snapshots must version their baseline and retain existing identifiers.

For annual preparation (#39), reuse existing source, organiser and stable event identities, retain 2027 evidence as historical context, and create new year-scoped claims only when supported. The synthetic lifecycle test demonstrates the query index can append mid-year and next-year entries without modifying prior observations; it is not a real 2028 research run or end-to-end annual automation.

Handoff: #49 consumes exact source histories and access failures for monitoring; #42 consumes event/candidate histories for deduplication and gap-aware discovery; #43 consumes validated field/decision references; future #40/#59-style updates append evidence before publication. These integrations are interfaces and workflow guidance, not completed automation in those separate issues.

## Provenance model and pilot audit — 16 December 2026 (#723)

Reviewed the frozen model at commit `235214c9f664072ac4e532c1c81a86e4064109eb` without re-fetching historical sources or changing the published calendar. The original curated pilot contains 15 classified source records, five organisations, five venues, five event identities, 34 claims, 27 decisions (22 selected, five unknown/held) and two access attempts. These counts describe this pilot only, not overall verification coverage.

| Pilot | Retained evidence and limitation |
| --- | --- |
| Crook Log | Reported 404 without recovered URL, January trade/public hour distinction, later hours and tariff unknown in the historical pilot. |
| Giant London Flea | Malformed January hours and March range retained alongside ticket evidence; March historically held. |
| Judy's Blackheath | Original borough disagreement retained with Greenwich selection; edition-specific admission options and unknown online fee. |
| Canary Wharf Winter Lights | Dated historical programme, free admission claim and explicitly unknown hours. |
| Seven Sisters | Conflicting operator hours, separate Sunday and bank holiday scopes, statutory calendar authority limited to dates, festive timetable held rather than asserting closure. |

Model and editorial workflow, authority classification, scoped multi-source claims, consultation precision, decisions, unknown/held dispositions and existing generated review reports are already documented above. Existing tests validate archive references/pointers, unique claim and decision IDs, inventory links and historical coverage; the published-claim audit separately validates actual retrieved-page evidence, explicit dates, normal-pattern qualifications and review metadata. Neither is independent source recertification.

Bounded validation improvement: the original pilot now has explicit regression checks requiring every selected decision to match a supporting claim's event identity, field, normalized value and exact scope, and requiring unknown/held decisions to retain a next review trigger. Specific pilot qualifications and source authority are also tested. This is a pilot-level contract, not a blanket assertion that every historical batch has exact atomic attribution; broader migration and review belong to the later slices.

Remaining #48 work: #724 historical 2026 reconciliation, #725 current 2027 missing-evidence inventory and bounded migration, #726 generated history/review workflow and integration handoff verification. Keep historical unknowns, failed retrievals and alternative values; do not invent missing consultation dates or treat archive links as fresh observations. Canonical path migration remains #287. No data, runtime, cutover or deployment configuration changes in this audit.
