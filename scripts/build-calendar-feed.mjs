// Writes the calendar subscription feed for every published year under data/:
// the active year and earlier years. Later (provisional) folders are left out.
// Usage: node scripts/build-calendar-feed.mjs <output-path>
import {readdirSync, writeFileSync} from "node:fs";
import process from "node:process";
import {ACTIVE_YEAR} from "../config/calendar.config.js";
import {buildCalendarFeed, selectPublishedYears} from "../js/core/calendarFeed.js";
import {getCalendarData} from "../js/data/index.js";

const output = process.argv[2];
if (!output) throw new Error("Usage: node scripts/build-calendar-feed.mjs <output-path>");

const folderYears = readdirSync(new URL("../data/", import.meta.url), {withFileTypes: true})
  .filter(entry => entry.isDirectory() && /^\d{4}$/.test(entry.name))
  .map(entry => Number(entry.name));

// getCalendarData throws when a year folder has no adapter, so no year is skipped silently.
const calendars = await Promise.all(selectPublishedYears(folderYears, ACTIVE_YEAR).map(getCalendarData));
writeFileSync(output, buildCalendarFeed(calendars, new Date()));
