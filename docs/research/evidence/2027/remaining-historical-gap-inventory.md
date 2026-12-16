# Remaining 2027 historical provenance inventory (#725)

The current published-claim worklist is the pinned `published-gap-manifest-2026-12-16.json` (#856–#860). It is separate from the frozen historical research inventory.

Run `node scripts/evidence/historicalGapReport.js` for the current historical summary, or add `--json` for exact records and pointers. Reuses the original 324 candidate crosswalk, current scheduled IDs, original verification archive index, held-candidate field dispositions, legacy source-reference review, narrative/atomic reviews, source registry and attribution overlays. It enumerates any verification JSON not in the original import, and unresolved attribution without copying original facts into a second store.

Historical imported access limitations remain accessible by their exact observation ID, recorded outcome and original locator, including failed direct retrieval with indexed material. These are preserved historical records, not automatically missing evidence. The heading-level negative/exclusion leads are intentionally not declared event identities or verified observations. An exact URL-only original reference is not an original observation; do not invent past source retrieval.

The next inventory pass will inspect any unimported manifests and unresolved attribution rows produced by CI, and distinguish recoverable migration from already recorded limitations. No actual migration or publication change is made by this report.
