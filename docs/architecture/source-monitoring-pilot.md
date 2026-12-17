# Bounded source monitoring pilot (#737)

## Decision and boundaries

Owner prioritized #49 on 17 December 2026. This design is the first slice, not a deployed service. The adjacent machine-readable pilot configuration is disabled and not approved for network execution. #738 implements detection and #739 implements scheduling/operations; #954 uses the same retrieval and evidence interfaces for new-event discovery; #39 reuses these for annual preparation. No active-year, calendar, cutover, secret, cloud-resource or CI-workflow change in this slice.

## Source selection

Use the existing published claim audit and `--monitoring-handoff` report, then resolve exact source IDs and observation IDs against canonical evidence (not a second source registry). Also allow held and historical candidates, including sources not attached to live published claims. Source selection is based on recorded authority, access outcome, relevance, last consultation and next editorial trigger. Prioritise imminent visitor impact and disappearing retrospective evidence per [continuous evidence maintenance](evidence-maintenance-policy.md). Never discard old editions because a date passed.

Nine sources selected from the actual evidence at commit `549326b4a1cfc67999d9673e0065c47df418a651`: four candidate scheduled reads and five manual-only controls. Historical consultation dates are not measured publication cadences. Weekly/fortnightly intervals below are conservative proposed polling frequencies, not observed update rates or commitments. Respect later exact-key deferrals and any known announcement dates. Earlier affirmative evidence may initiate an editorial review without violating request limits.

| Source | Purpose | Initial mode |
| --- | --- | --- |
| Borough Market festive notice | Dated closure vs historical year rollover | Weekly candidate |
| Acton Market closure policy | Winter boundary and conflicting wording | Weekly candidate |
| Duck Pond Ruislip programme | Newly dated listings, archive and usual patterns | Weekly candidate |
| Westminster compliance | Stale policy, authority and version change | Fortnightly candidate |
| Brixton festive article | Owner-rendered timetable; prior direct access failure | Manual only |
| Capital Carboot contact | Operator escalation; not a programme | Manual only |
| Local Makers visitor programme | Dynamic content and owner evidence | Manual only |
| Local Makers Corner Corner venue | Held editions and rendered page-not-found | Manual only |
| Westminster decision record | Prior inaccessible official decision | Manual only |

Each config entry references an existing exact source and evidence observation; resolve publisher, URL, role and prior outcomes rather than duplicating them. Reconcile current claims, held occurrences and historical facts at run time. Do not hard-code event IDs from guessed associations. Manual-only rows never enter scheduled network work. No automatic contact form submission or email to operators.

## Retrieval and safety contract (#738)

Before any scheduled fetch, verify actual access terms, robots rules, rate limits and suitability per URL/host. Prefer official feeds/structured data when documented. If approval or robots interpretation is unavailable, defer to manual. A candidate is not an approved crawler target. Use read-only HTTPS GET, identifiable user agent, conditional requests when supported, explicit allowlisted hosts/redirect targets and public destination validation at each hop (reject private/link-local/loopback addresses, credentials, non-HTTPS and unsafe redirects; protect against DNS rebinding). Do not bypass blocks, authentication, CAPTCHA or paywalls. No cookies, personal data, browser session credentials, arbitrary script execution or external content as instructions.

Proposed limits are enforced across jobs, not just individual calls: at most four scheduled source URLs, 12 total HTTP requests per rolling 24 hours including redirects, robots and retries, three per host, one in flight, minimum ten seconds between host requests, 20-second timeout, 2 MiB bounded decoded response, two redirects, ten-minute run deadline. Respect Retry-After and stronger host restrictions. If budget is exhausted, defer; do not silently miss work. No paid API or AI calls in this pilot. Review limits before enabling.

## Observation and review contract

Separate retrieval outcome (success, not modified, redirect, blocked, not found, throttled, timeout, invalid response, failure) from content result (baseline established, unchanged, changed, stale year, parser uncertain) and editorial decision (not yet reviewed). A hash change is a lead, not factual proof. Normalize only known noise, retain meaningful dates/hours/venue/price and exact scope; retain raw digest and version of extraction method without storing whole pages. A failed retrieval is not a changed or empty programme. Initial baseline and HTTP 304 do not certify claims. Distinguish rendered 404 from HTTP 404. Confirm transient failures with later permissible checks; alert on first material change, repeated failure, recovery or stale-year evidence. Never infer cancellation, reopening or an event taking place from disappearance, date passage or recurrence.

Append observations to canonical evidence with stable IDs, actual consultation time/date, exact URL and outcome, safe locator/extract, source identity, prior observation reference and affected claim/edition keys where supported. Preserve unresolved links as leads. Store operational checkpoints separately as derived/reconstructible state, not a competing research database. Reuse the existing evidence query and report interface; never rewrite archived snapshots. Keep unpublished/held facts out of visitor assets. Generated review items identify source, before/after, exact affected claims, event date vs consultation date, confidence/limitations and next trigger. Dedup by source identity, result class, content/extraction version and affected scope; recovery reopens review only when materially justified. No automated production edits or status promotion.

## Operations (#739)

Prefer GitHub Actions for bounded scheduled and manual runs, persisted state/locking and reviewed evidence PRs. No new infrastructure until access review, cost/permission approval and local/CI tests. Use a separate project-scoped service identity, minimal GitHub permissions and protected merge; no fork execution with secrets, no cutover credentials or state reuse. Reuse existing Cloudflare/Healthchecks.io patterns only for an independent missed-run check if needed, with distinct resources and alert routing. Require verified access to administration APIs; current chat connector does not manage GitHub secrets or Cloudflare/Healthchecks directly. Design one-time secure owner consent/bootstrap, then routine automation, revocation and recovery. Do not copy credentials through chat. Provide kill switch, backoff, clear run outcomes and health signals distinguishing job finished from sources succeeded. No paid activation without approval.

Estimate: three weekly reads plus one fortnightly read averages 3.5 scheduled source reads per week before preflights/redirects/retries. Maximum configured 12 HTTP requests in any rolling 24h; no paid search/model services. Actual runner minutes, data transfer, failures, review burden and costs must be measured during #739; no cost guarantee or live poll performed here.

## Acceptance handoff

#738: offline fixtures for 200/304, changed dates vs navigation noise, redirects, 404, 429, timeout, stale year, unavailable parser, blocked manual targets, robots/access refusal, budget exhaustion, past/future scopes and safe URL handling. Verify known observations and exact IDs; no live evidence promotion from fixtures. #739: bounded manual run after approval, then scheduled pilot, dedup and persistence across repeated runs, lock contention, missed-run and failure/recovery alerts, safe stop, evidence-linked report, measured cost and documented owner setup. #954: consume discovery leads separately; verify missing past and future editions with primary evidence. #737 is design and selection only, not proof of source polling, coverage or delivery.

First review date 23 December 2026 reflects recorded holiday/decision triggers; it is a review checkpoint, not a promise to poll then. No scheduled activation until approved and implemented.
