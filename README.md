# Greater London Markets & Events Calendar

A static vanilla-JavaScript calendar for markets and public events across Greater London. The 2026 schedule is retained as the historical Acton and Chiswick record; the expanded geographic coverage begins with 2027.

Live application: https://sachinkainth.github.io/greater-london-markets-events-calendar/

## Architecture

The application separates shared calendar functionality from annual schedules:

- `config/calendar.config.js` selects the year displayed by the public site.
- `js/core/` contains the year-independent calendar renderer, event engine, date utilities, DOM helpers and navigation.
- `data/event-catalog.json` is the canonical shared event catalogue and contains shared event defaults, including semantic categories, event-specific presentation classes, names, links and times. Categories describe what an event is; presentation classes independently control its colour.
- `data/YEAR/calendar.json` contains the canonical schedule, including recurring rules, individual dates and exceptions.
- `data/2027/holiday-review.json` contains generated review-only event IDs (not confirmed openings).
- `data/schemas/` contains portable JSON Schema contracts. `js/data/` contains only loading and compatibility adapters, never manually maintained event records.

Annual data is loaded dynamically from the selected year's folder. There is no central year registry to update.

## Selecting the public calendar year

The only setting needed to select the public calendar is `ACTIVE_YEAR` in `config/calendar.config.js`.

It remains set to `2026` until the 2027 calendar has been verified and is ready to be published.

To add a future year:

1. Create `data/YEAR/calendar.json` with `year` matching the folder name, a `status`, and `individualEvents`, `monthlyEvents`, `weeklyEvents` arrays (and `normalSchedules` where appropriate). Create a thin named export adapter at `js/data/YEAR/calendar.js`, following 2026's adapter; if separate generated review data is required, follow the 2027 composition adapter.
2. Define that year's individual dates, recurring schedules and exceptions.
3. Add only year-specific differences from the shared catalogue as event `overrides`.
4. Add tests and verify dates, exceptions and links.
5. Change `ACTIVE_YEAR` when the public site should display that year.

No central import or registry needs to be edited when a year is added. Only the new year's data and thin adapter are needed.

## Calendar subscription feed

The site publishes `calendar.ics`, an iCalendar subscription feed. It lists every occurrence of the published years: `ACTIVE_YEAR` and every earlier year folder under `data/`. A later, provisional year folder is never included; it joins the feed when `ACTIVE_YEAR` is changed to it. Each entry matches what the site shows for that date.

- Every entry is an all-day event (an agreed product choice). Short hours such as `10:00–16:00` appear in the title. Every hours text appears in the notes.
- Usual-schedule (normal) entries are titled `Usual: ...`, and their notes say they are not confirmed dates.
- Notes contain only the hours, the usual-schedule warning and the organiser link. Research and evidence fields are never published.
- An entry's UID is built from its event ID, date and session. It stays the same when an event is renamed, its hours change, or a usual-schedule date is confirmed. A moved date appears as a new entry and the old one is removed.

Compatibility with specific calendar applications (Google Calendar, Apple Calendar, Outlook), and their refresh behaviour, has not yet been verified with real subscriptions.

The feed is generated at deploy time by `scripts/metadata/stage_public_site.py`, which runs `node scripts/build-calendar-feed.mjs` and counts the feed in the site's file and byte budgets. It is not committed. To inspect it locally:

```bash
node scripts/build-calendar-feed.mjs /tmp/calendar.ics
```

## Shared defaults and annual overrides

Event descriptions are shared where they genuinely remain the same. An annual schedule can override individual properties without copying the whole definition.

A schedule can use:

- `overrides` for values that differ throughout a whole year.
- `overridesByMonth` for month-specific values, keyed by month number from `1` to `12`.

The shared catalogue can also define `overridesByMonth` when a seasonal value is genuinely common across years. An annual override takes precedence over the shared default; an annual month override takes precedence over both.

For example:

```json
{
  "sunday": 1,
  "eventId": "flowers",
  "overridesByMonth": {
    "1": {
      "time": "09:30–15:30",
      "link": "https://example.com/winter-market/",
      "appendDateToLink": false
    },
    "6": {
      "time": "09:00–16:00"
    }
  }
}
```

Only changed fields need to be specified. This allows event timings and links to vary by season or month without copying the whole event definition. A specific date can still be represented as an individual event when it has its own details.

## Annual data status

The 2026 dataset preserves the dates and recurrence rules from the original application, includes the four published Open Art Spaces dates and records the W4 Art & Design Winter Fair on 20–21 November.

The 2027 dataset is deliberately marked provisional. Its recurring pattern is carried forward from 2026, and individually announced events are added only when their dates and venues are published. The Open Art Show is represented by six individual dates, 4–9 February 2027. Confirmed Greater London additions include Local Makers Market dates, Adams Antiques Fairs, The Decorative Fair, London Art Fair, Affordable Art Fair, specialist art and antiques fairs, food festivals and the Spirit of Christmas Fair. The Food Market's Easter and post-Christmas closures follow the organiser's published policy.

Seasonal and special event dates must be verified against organiser information each year. In particular, don't assume all first-Sunday markets keep identical opening hours or schedules through the year.

## Running locally

This is a static site. From the repository root, start a local HTTP server, for example:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Tests

Install dependencies with:

```bash
npm ci
```

Run the Jest suite:

```bash
npm test
```

Generate coverage:

```bash
npm run test:coverage
```

CI checks calendar rendering, event counts and deterministic URL generation. It does not make every historic event page a blocking live request: organisers and listing sites may retire date-specific pages after an event. Upcoming event pages and canonical organiser links should be checked separately before each annual release.

## Editing canonical data

Edit JSON files under `data/`, not JavaScript adapters. Keep stable IDs, array ordering, two-space indentation, UTF-8 and a final newline. Use null/absence only according to the domain contract; never infer missing admission, coordinates or holiday openings. Keep research evidence linked by stable identifiers in the separate evidence database (see #287); do not duplicate it in published records. Regenerate the 2027 review index using `node scripts/evidence/holidayReviewData.js --write` after reviewed claim dispositions change.

Run `npm run validate:data` for strict duplicate-key, adapter parity and semantic checks. The independent Draft 2020-12 schema gate uses isolated, build-only Ajv 8.17.1 (no browser dependency). To run it locally in a POSIX shell:

```bash
export CALENDAR_SCHEMA_TOOLS="$(mktemp -d)"
npm install --prefix "$CALENDAR_SCHEMA_TOOLS" --ignore-scripts --no-audit --no-fund ajv@8.17.1
node scripts/validate-json-schema.mjs
```

The historical data migration parity workflow is manual-only and compares the pinned pre/post-migration commits. It does not gate legitimate future research edits. General schema and semantic validation remain permanent. Native JSON imports require modern browsers and a server that serves `.json` as `application/json`.
