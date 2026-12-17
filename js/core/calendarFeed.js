// iCalendar (RFC 5545) subscription feed of every published occurrence.
// Every entry is all-day by design: hours stay as text in the title and notes.
import {buildOccurrenceIndex} from "./occurrenceIndex.js";

const UID_DOMAIN = "greater-london-markets-events-calendar";
const MAX_LINE_OCTETS = 75;
const TITLE_HOURS = /^(From )?\d\d:\d\d(–\d\d:\d\d)?$/;
const USUAL_SCHEDULE_NOTE = "Usual schedule, not a confirmed date: check with the organiser before travelling.";

export function buildCalendarFeed(calendars, generatedAt) {
  const stamp = generatedAt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Greater London Markets and Events Calendar//Feed//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Greater London markets and events",
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H"
  ];
  for (const calendarData of calendars) {
    for (const occurrence of buildOccurrenceIndex(calendarData).occurrences) {
      lines.push(...eventLines(occurrence, stamp));
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

function eventLines({eventId, date, kind, sessionId, event}, stamp) {
  const isUsual = kind === "normal";
  const title = (isUsual ? "Usual: " : "") + event.name +
    (TITLE_HOURS.test(event.time ?? "") ? " (" + event.time + ")" : "");
  // Allowlisted fields only: resolved events also carry internal research notes.
  const notes = [
    event.time && "Hours: " + event.time,
    isUsual && USUAL_SCHEDULE_NOTE,
    event.link
  ].filter(Boolean);
  const uidParts = [eventId, date, kind, sessionId].filter(part => part !== null);
  return [
    "BEGIN:VEVENT",
    "UID:" + uidParts.map(encodeURIComponent).join("/") + "@" + UID_DOMAIN,
    "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + date.replace(/-/g, ""),
    "DTEND;VALUE=DATE:" + nextDay(date),
    "TRANSP:TRANSPARENT",
    "SUMMARY:" + escapeText(title),
    ...(event.location ? ["LOCATION:" + escapeText(event.location)] : []),
    "DESCRIPTION:" + escapeText(notes.join("\n")),
    "END:VEVENT"
  ];
}

function nextDay(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10).replace(/-/g, "");
}

function escapeText(value) {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function utf8Length(character) {
  const codePoint = character.codePointAt(0);
  return codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
}

// Folds by UTF-8 octets on character boundaries; continuation lines start with a space.
function foldLine(line) {
  const segments = [];
  let current = "", octets = 0;
  for (const character of line) {
    const size = utf8Length(character);
    if (octets + size > MAX_LINE_OCTETS) {
      segments.push(current);
      current = " ";
      octets = 1;
    }
    current += character;
    octets += size;
  }
  segments.push(current);
  return segments.join("\r\n");
}
