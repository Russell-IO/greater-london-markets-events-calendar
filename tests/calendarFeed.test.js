/** @jest-environment node */
import {buildCalendarFeed} from "../js/core/calendarFeed.js";

const generatedAt = new Date("2026-12-17T10:30:00Z");
const year = (changes = {}) => ({year: 2027, status: "provisional", individualEvents: [], weeklyEvents: [], monthlyEvents: [], ...changes});
const unfold = feed => feed.replace(/\r\n /g, "");
const events = feed => unfold(feed).split("BEGIN:VEVENT\r\n").slice(1).map(block => block.split("\r\nEND:VEVENT")[0]);

test("wraps occurrences in a valid calendar with CRLF line endings", () => {
  const feed = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02"}]})], generatedAt);
  expect(feed.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:")).toBe(true);
  expect(feed.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(feed.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  expect(events(feed)).toHaveLength(1);
});

test("every occurrence is an all-day event ending the next day", () => {
  const feed = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-12-31"}]})], generatedAt);
  const [event] = events(feed);
  expect(event).toContain("DTSTART;VALUE=DATE:20271231");
  expect(event).toContain("DTEND;VALUE=DATE:20280101");
  expect(event).toContain("DTSTAMP:20261217T103000Z");
  expect(event).toContain("TRANSP:TRANSPARENT");
});

test("short hours go in the title and every hours text goes in the notes", () => {
  const feed = buildCalendarFeed([year({individualEvents: [
    {eventId: "foodMarket", date: "2027-01-02", overrides: {name: "Short", time: "10:00–16:00"}},
    {eventId: "foodMarket", date: "2027-01-03", overrides: {name: "Long", time: "Hours vary seasonally; check organiser"}}
  ]})], generatedAt);
  const [short, long] = events(feed);
  expect(short).toContain("SUMMARY:Short (10:00–16:00)");
  expect(short).toContain("DESCRIPTION:Hours: 10:00–16:00");
  expect(long).toContain("SUMMARY:Long\r\n");
  expect(long).toContain("Hours: Hours vary seasonally\\; check organiser");
});

test("usual-schedule entries say they are not confirmed dates", () => {
  const feed = buildCalendarFeed([year({normalSchedules: [{eventId: "foodMarket", days: {6: {opens: "09:00", closes: "15:00"}}, from: "2027-01-02", until: "2027-01-02"}]})], generatedAt);
  const [event] = events(feed);
  expect(event).toMatch(/SUMMARY:Usual: .+ \(09:00–15:00\)/);
  expect(event).toContain("Usual schedule\\, not a confirmed date");
});

test("identities are stable, unique across years and survive renames", () => {
  const first = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02", overrides: {name: "Old"}}]})], generatedAt);
  const renamed = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02", overrides: {name: "New"}}]})], new Date("2027-03-01T00:00:00Z"));
  const uid = feed => events(feed)[0].match(/UID:(.*)/)[1];
  expect(uid(first)).toBe(uid(renamed));
  const twoYears = buildCalendarFeed([
    {year: 2026, status: "established", individualEvents: [{eventId: "foodMarket", date: "2026-01-03"}], weeklyEvents: [], monthlyEvents: []},
    year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02"}]})
  ], generatedAt);
  const uids = events(twoYears).map(event => event.match(/UID:(.*)/)[1]);
  expect(new Set(uids).size).toBe(2);
});

test("escapes text and folds long lines at 75 octets without splitting characters", () => {
  const name = "Café, Market; Line\\Break " + "é".repeat(60);
  const feed = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02", overrides: {name}}]})], generatedAt);
  for (const line of feed.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
  expect(unfold(feed)).toContain("SUMMARY:Café\\, Market\\; Line\\\\Break " + "é".repeat(60));
});

test("includes location and organiser link but never research notes", () => {
  const admission = {status: "free", notes: "internal research prose", evidence: {url: "https://evidence.example", reviewedOn: "2026-12-10"}};
  const feed = buildCalendarFeed([year({individualEvents: [{eventId: "foodMarket", date: "2027-01-02", overrides: {location: "Somewhere, London", link: "https://example.org/a", admission}}]})], generatedAt);
  const [event] = events(feed);
  expect(event).toContain("LOCATION:Somewhere\\, London");
  expect(event).toContain("https://example.org/a");
  expect(event).not.toMatch(/research prose|evidence\.example|reviewedOn/);
});

test("the published feed lists exactly the occurrences the site shows for every year", async () => {
  const {getCalendarData} = await import("../js/data/index.js");
  const {buildOccurrenceIndex} = await import("../js/core/occurrenceIndex.js");
  const calendars = await Promise.all([2026, 2027].map(getCalendarData));
  const expected = calendars.reduce((total, calendarData) => total + buildOccurrenceIndex(calendarData).occurrences.length, 0);
  const uids = events(buildCalendarFeed(calendars, generatedAt)).map(event => event.match(/UID:(.*)/)[1]);
  expect(uids).toHaveLength(expected);
  expect(new Set(uids).size).toBe(expected);
});
