/** @jest-environment node */
import ICAL from "ical.js";
import {readdirSync} from "node:fs";
import {buildCalendarFeed, selectPublishedYears} from "../js/core/calendarFeed.js";
import {buildOccurrenceIndex} from "../js/core/occurrenceIndex.js";
import {getCalendarData} from "../js/data/index.js";
import {ACTIVE_YEAR} from "../config/calendar.config.js";

const generatedAt = new Date("2026-12-17T10:30:00Z");
const year = (changes = {}) => ({year: 2027, status: "provisional", individualEvents: [], weeklyEvents: [], monthlyEvents: [], ...changes});
// Clears the catalogue default hours so each test controls the title.
const edition = (date, overrides = {}) => ({eventId: "foodMarket", date, overrides: {time: undefined, ...overrides}});

// Independent parser: asserts on parsed values, not on our own serialisation.
function parseEvents(feed) {
  const calendar = new ICAL.Component(ICAL.parse(feed));
  return calendar.getAllSubcomponents("vevent").map(vevent => ({
    uid: vevent.getFirstPropertyValue("uid"),
    start: vevent.getFirstPropertyValue("dtstart"),
    end: vevent.getFirstPropertyValue("dtend"),
    summary: vevent.getFirstPropertyValue("summary"),
    location: vevent.getFirstPropertyValue("location"),
    description: vevent.getFirstPropertyValue("description"),
    transparency: vevent.getFirstPropertyValue("transp"),
    stamp: vevent.getFirstPropertyValue("dtstamp")
  }));
}
const only = calendarData => parseEvents(buildCalendarFeed([calendarData], generatedAt))[0];

test("serialises CRLF lines of at most 75 octets", () => {
  const name = "Café, Market; Line\\Break " + "é".repeat(60);
  const feed = buildCalendarFeed([year({individualEvents: [edition("2027-01-02", {name})]})], generatedAt);
  expect(feed.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
  expect(feed.endsWith("END:VCALENDAR\r\n")).toBe(true);
  for (const line of feed.split("\r\n")) {
    expect(line).not.toMatch(/[\r\n]/);
    expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
  }
  expect(parseEvents(feed)[0].summary).toBe(name);
});

test("every occurrence is an all-day event ending the next day, across a year boundary", () => {
  const event = only(year({individualEvents: [edition("2027-12-31")]}));
  expect(event.start.isDate).toBe(true);
  expect(event.start.toString()).toBe("2027-12-31");
  expect(event.end.isDate).toBe(true);
  expect(event.end.toString()).toBe("2028-01-01");
  expect(event.stamp.toString()).toBe("2026-12-17T10:30:00Z");
  expect(event.transparency).toBe("TRANSPARENT");
});

test("short hours go in the title and every hours text goes in the notes", () => {
  const feed = buildCalendarFeed([year({individualEvents: [
    edition("2027-01-02", {name: "Short", time: "10:00–16:00"}),
    edition("2027-01-03", {name: "Long", time: "Hours vary seasonally; check organiser"})
  ]})], generatedAt);
  const [short, long] = parseEvents(feed);
  expect(short.summary).toBe("Short (10:00–16:00)");
  expect(short.description.split("\n")[0]).toBe("Hours: 10:00–16:00");
  expect(long.summary).toBe("Long");
  expect(long.description.split("\n")[0]).toBe("Hours: Hours vary seasonally; check organiser");
});

test("usual-schedule entries are marked in the title and notes", () => {
  const event = only(year({normalSchedules: [{eventId: "foodMarket", days: {6: {opens: "09:00", closes: "15:00"}}, from: "2027-01-02", until: "2027-01-02"}]}));
  expect(event.summary).toMatch(/^Usual: .+ \(09:00–15:00\)$/);
  expect(event.description).toContain("Usual schedule, not a confirmed date");
});

test("a usual-schedule date keeps its UID when the organiser confirms it", () => {
  const usual = only(year({normalSchedules: [{eventId: "foodMarket", days: {6: {opens: "09:00", closes: "15:00"}}}]}));
  const confirmedYear = year({
    individualEvents: [edition("2027-01-02", {name: "Confirmed"})],
    normalSchedules: [{eventId: "foodMarket", days: {6: {opens: "09:00", closes: "15:00"}}}]
  });
  const confirmed = parseEvents(buildCalendarFeed([confirmedYear], generatedAt)).find(event => event.start.toString() === "2027-01-02");
  expect(confirmed.summary).toBe("Confirmed");
  expect(confirmed.uid).toBe(usual.uid);
});

test("UIDs survive renames, stay unique across years and keep sessions distinct", () => {
  const before = only(year({individualEvents: [edition("2027-01-02", {name: "Old"})]}));
  const after = only(year({individualEvents: [edition("2027-01-02", {name: "New"})]}));
  expect(after.uid).toBe(before.uid);
  const sessions = parseEvents(buildCalendarFeed([year({individualEvents: [
    {...edition("2027-01-02"), sessionId: "a/b"}, {...edition("2027-01-02"), sessionId: "a"}
  ]})], generatedAt));
  expect(new Set(sessions.map(event => event.uid)).size).toBe(2);
});

test("rejects two occurrences that would share a UID", () => {
  const legacyAndExplicit = year({
    individualEvents: [edition("2027-01-03")],
    monthlyEvents: [{eventId: "foodMarket", sunday: 1}]
  });
  expect(() => buildCalendarFeed([legacyAndExplicit], generatedAt)).toThrow("Duplicate calendar feed UID");
});

test.each([["CRLF", "\r\n"], ["LF", "\n"], ["CR", "\r"]])("escapes %s inside text as a newline", (_, newline) => {
  const calendarData = year({individualEvents: [edition("2027-01-02", {name: "Market" + newline + "X-TEST:injected"})]});
  expect(buildCalendarFeed([calendarData], generatedAt)).not.toMatch(/\r\nX-TEST:injected/);
  expect(only(calendarData).summary).toBe("Market\nX-TEST:injected");
});

test("rejects control characters that iCalendar text cannot carry", () => {
  expect(() => buildCalendarFeed([year({individualEvents: [edition("2027-01-02", {name: "Bad\u0007bell"})]})], generatedAt)).toThrow("control character");
});

test("notes hold only the allowlisted fields, never research notes", () => {
  const admission = {status: "free", notes: "internal research prose", evidence: {url: "https://evidence.example", reviewedOn: "2026-12-10"}};
  const event = only(year({individualEvents: [edition("2027-01-02", {location: "Somewhere, London", link: "https://example.org/a", admission})]}));
  expect(event.location).toBe("Somewhere, London");
  expect(event.description).toBe("https://example.org/a");
});

test("publishes the active year and earlier years, never a provisional future folder", () => {
  expect(selectPublishedYears([2027, 2025, 2026], 2026)).toEqual([2025, 2026]);
  expect(selectPublishedYears([2026, 2027, 2028], 2026)).toEqual([2026]);
  expect(() => selectPublishedYears([2027], 2026)).toThrow("no data folder");
});

const UID_SUFFIX = "@greater-london-markets-events-calendar";
const USUAL_WARNING = "Usual schedule, not a confirmed date: check with the organiser before travelling.";
const SATURDAYS = {6: {opens: "09:00", closes: "15:00"}};
const byStart = feed => new Map(parseEvents(feed).map(event => [event.start.toString(), event]));

test("emits the exact production fields, with session-aware encoded UIDs", () => {
  const feed = buildCalendarFeed([year({individualEvents: [
    {...edition("2027-03-31", {name: "Night, Market", time: "18:00–23:00", location: "Yard; Unit 4", link: "https://example.org/n"}), sessionId: "late/b;c"}
  ]})], generatedAt);
  const [event] = parseEvents(feed);
  expect(event.uid).toBe("foodMarket/2027-03-31/late%2Fb%3Bc" + UID_SUFFIX);
  expect(event.start.toICALString()).toBe("20270331");
  expect(event.end.toICALString()).toBe("20270401");
  expect(event.summary).toBe("Night, Market (18:00–23:00)");
  expect(event.location).toBe("Yard; Unit 4");
  expect(event.description).toBe("Hours: 18:00–23:00\nhttps://example.org/n");
});

test("a usual-schedule entry carries the exact title and warning", () => {
  const event = only(year({normalSchedules: [{eventId: "foodMarket", days: SATURDAYS, from: "2027-01-02", until: "2027-01-02"}]}));
  expect(event.uid).toBe("foodMarket/2027-01-02" + UID_SUFFIX);
  expect(event.summary).toMatch(/^Usual: [^\n]+ \(09:00–15:00\)$/);
  expect(event.description.split("\n")).toEqual(["Hours: 09:00–15:00", USUAL_WARNING, expect.stringMatching(/^https:/)]);
});

test("excluded dates, excluded months and withheld holiday-review dates are not published", () => {
  const calendarData = year({
    holidayReviewEventIds: ["foodMarket"],
    normalSchedules: [{eventId: "foodMarket", days: SATURDAYS, until: "2027-02-28", exclude: {dates: ["2027-01-09"], months: [2]}}]
  });
  const dates = [...byStart(buildCalendarFeed([calendarData], generatedAt)).keys()];
  expect(dates).toEqual(["2027-01-02", "2027-01-16", "2027-01-23", "2027-01-30"]);
});

describe("successive feeds keep subscribers' entries consistent", () => {
  const before = buildCalendarFeed([year({individualEvents: [edition("2027-01-02", {name: "Market", time: "10:00–14:00"}), edition("2027-01-09", {name: "Market"})]})], generatedAt);
  const later = new Date("2026-12-18T10:30:00Z");

  test("an ordinary edit updates the same UID in place", () => {
    const after = buildCalendarFeed([year({individualEvents: [edition("2027-01-02", {name: "Renamed", time: "11:00–15:00", location: "New venue"}), edition("2027-01-09", {name: "Market"})]})], later);
    const [old, edited] = [byStart(before).get("2027-01-02"), byStart(after).get("2027-01-02")];
    expect(edited.uid).toBe(old.uid);
    expect(edited.summary).toBe("Renamed (11:00–15:00)");
    expect(edited.location).toBe("New venue");
    expect(edited.stamp.compare(old.stamp)).toBe(1);
  });

  test("a moved occurrence drops the old UID and publishes the new date", () => {
    const after = buildCalendarFeed([year({individualEvents: [edition("2027-01-03", {name: "Market", time: "10:00–14:00"}), edition("2027-01-09", {name: "Market"})]})], later);
    const uids = parseEvents(after).map(event => event.uid);
    expect(uids).not.toContain(byStart(before).get("2027-01-02").uid);
    expect(uids).toContain("foodMarket/2027-01-03" + UID_SUFFIX);
  });

  test("a removed occurrence disappears and the rest are unchanged", () => {
    const after = buildCalendarFeed([year({individualEvents: [edition("2027-01-09", {name: "Market"})]})], later);
    expect(parseEvents(after).map(event => event.uid)).toEqual([byStart(before).get("2027-01-09").uid]);
  });
});

function expectedEntry({eventId, date, sessionId, event}) {
  const isUsual = event.scheduleStatus === "normal";
  const shortHours = /^(From )?\d\d:\d\d(–\d\d:\d\d)?$/.test(event.time ?? "");
  const [y, m, d] = date.split("-").map(Number);
  return {
    uid: [eventId, date, ...(sessionId === null ? [] : [sessionId])].map(encodeURIComponent).join("/") + UID_SUFFIX,
    start: date.replace(/-/g, ""),
    end: new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, ""),
    summary: (isUsual ? "Usual: " : "") + event.name + (shortHours ? " (" + event.time + ")" : ""),
    location: event.location,
    description: [event.time && "Hours: " + event.time, isUsual && USUAL_WARNING, event.link].filter(Boolean).join("\n")
  };
}

// Simulates activation by passing a different active year; production config is untouched.
test.each([["the current active year", ACTIVE_YEAR], ["a simulated 2027 activation", 2027]])(
  "real data under %s: every occurrence is published with exact fields", async (_, activeYear) => {
    const folders = readdirSync("data", {withFileTypes: true})
      .filter(entry => entry.isDirectory() && /^\d{4}$/.test(entry.name)).map(entry => Number(entry.name));
    const years = selectPublishedYears(folders, activeYear);
    expect(years.every(published => published <= activeYear)).toBe(true);
    const calendars = await Promise.all(years.map(getCalendarData));
    const parsed = parseEvents(buildCalendarFeed(calendars, generatedAt));
    const occurrences = calendars.flatMap(calendarData => buildOccurrenceIndex(calendarData).occurrences);
    expect(parsed).toHaveLength(occurrences.length);
    const actual = parsed.map(event => ({
      uid: event.uid, start: event.start.toICALString(), end: event.end.toICALString(),
      summary: event.summary, location: event.location ?? undefined, description: event.description
    }));
    expect(actual).toEqual(occurrences.map(expectedEntry));
  }, 60000);
