# Historical 2026 evidence (#724)

Historical schedule evidence recovered from pinned original audits, not fresh source certification. Keep the 2027 frozen archive and existing shared metadata ledgers unchanged. This is a year-scoped companion to the existing evidence store; query integration and broader path migration are tracked in #726 and #287.

## First bounded migration — 16 December 2026

`audit-recheck-2026-11-28.json` records four event identities, 11 exact source identities, 11 reported observations, 13 scoped claims and 10 historical decisions. The original audit's dated recheck establishes day precision, not exact timestamps or an individual decision date. The archive commit, blob hash and line locators are retained. Source roles distinguish direct organiser/venue evidence from a secondary report of an organiser poster. No live pages were fetched.

- Duck Pond Christmas: four weekend occurrences have a conflicting 15:00 versus 16:00 close; the selected historical value is not confirmation that the public opening window ends at 15:00. Booking hours remain qualified.
- Three Acton additions: recover the edition-specific dates, hours and venue from the original dated recheck; the Little Club registration source is attributed only to hours here. No repeat migration of existing admission or geographic metadata.
- Remaining historical review: reconcile other schedule rows, the other festive dates, link audit and redirect outcomes, excluded/held candidates, old source records and remaining unknowns against existing metadata. The 2027 archive and shared metadata evidence must be consulted before adding records. Missing precise links or dates remain unknown; no indiscriminate re-research.

This is not the completion of #724 or a claim of full 2026 evidence coverage.

## Second bounded migration — 16 December 2026

`audit-standing-schedule-2026.json` preserves six recurring event identities, 8 exact source records, 9 historical observations, 14 claims and 14 decisions. The 27 November review table provides day precision for standing rules; two Flower Market entries rely on the undated schedule decision/summary, so their individual consultation dates are explicitly unknown. Standing policies do not establish all individual dates. Existing #31 shared geography/admission records are not copied. The FoodSt profile's exact recurrence source URL is not established by this section; leave it for the remaining historical review rather than attribute the rule to the organiser by inference. The Christmas Duck Pond edition remains separate from the regular rule. Source identities may recur across batches; the observation IDs represent separate documented claims or review contexts, not independent confirmations.

## Combined historical schedule reconciliation — 16 December 2026

This inventory covers the original consolidated 2026 schedule and link audit, at the immutable archive commit `fd8a6f89eec48c0c9fc3500d82a91cc414f6ebc3` (blob `aa07f872228caff0fcb7e797ae620a298c168bd1`). It includes the dated November rechecks. The five JSON batches are the structured records; the table below is a migration checkpoint, not an independently edited source of truth. Existing shared geography/admission evidence remains in `../metadata/` and is discoverable via the existing metadata history report; do not treat current shared catalogue metadata as edition-specific historical confirmation.

| Measure | Count |
| --- | ---: |
| Published event identities represented | 14 |
| Explicit date pairs with historical date and hours decisions | 22/22 |
| Monthly/weekly rules with historical recurrence and hours decisions | 7/7 |
| Source records across batches / distinct exact URL identities | 35 / 27 |
| Historical observations and summary records | 29 |
| Observations with unknown exact source URL | 6 |
| Observations with unknown consultation date | 10 |
| Scoped claims | 45 |
| Schedule decisions (selected / held) | 39 / 1 |
| Contradictory claims retained | 3 |
| Duplicate observation, claim or decision IDs | 0 |
| Link checks reported in aggregate / individually described date mismatches | 58 / 3 |
| Stable link decisions | 10 |
| Candidate dispositions (excluded / held) | 5 / 2 |
| Candidate dispositions without exact source URL | 4 |

### Remaining historical limitations and handoff

- The six missing exact source identities are the Open Art Spaces updates, Duck Pond festive summary and identity decision, FoodSt standing summary, and car boot and antiques hours summaries. The identity decision is editorial, not an additional source retrieval. See the individual records for the ten unknown consultation dates. Unknown fields are not recertified.
- All 22 explicit dates and seven recurrence rules have recorded historical schedule decisions, but coverage does not prove that events actually took place. The weekday and weekend Duck Pond closing-time disagreements remain visible; the selected values are editorial decisions.
- The original link audit describes 58 checks but does not preserve a complete per-URL log, exact requested/resolved URLs, HTTP status codes or per-outcome counts. Three date mismatches and ten stable destinations are recoverable. Do not infer the remaining results from URL patterns.
- Seven Acton candidate dispositions (one aggregate) are retained; four lack exact URLs. The unsupported Open Art date is held separately. A held exhibition envelope is not a daily schedule.
- The historical schedule batches intentionally do not recopy shared catalogue geography and admission ledgers. Only three event identities have explicit venue decisions in these batches; other venue summaries remain in the pinned audit, and historic location specificity, coordinates and admission remain separate review dimensions. The original Makers Market summary and December recheck report different postcodes; this is not resolved by the schedule migration. Refer to `../../metadata-coverage-and-venue-verification.md` and #628/#629 for outstanding metadata research. No claim of complete historical field-level attribution, exhaustive original research retrieval, or fresh verification.
- #725 handles remaining 2027 provenance inventory, #726 query/report integration and maintenance handoff, #287 canonical path consolidation. No public schedule or operational configuration changed.

The combined regression test checks the schedule/date/rule coverage and exact source identities, cross-batch references and duplicate IDs. It deliberately leaves unknown source/date precision and unresolved candidates visible.
