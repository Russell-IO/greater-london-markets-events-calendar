// Writes the calendar subscription feed for every year folder under data/.
// Usage: node scripts/build-calendar-feed.mjs <output-path>
import {readdirSync, writeFileSync} from "node:fs";
import process from "node:process";
import {buildCalendarFeed} from "../js/core/calendarFeed.js";
import {getCalendarData} from "../js/data/index.js";

const output = process.argv[2];
if (!output) throw new Error("Usage: node scripts/build-calendar-feed.mjs <output-path>");

const dataDirectory = new URL("../data/", import.meta.url);
const years = readdirSync(dataDirectory, {withFileTypes: true})
  .filter(entry => entry.isDirectory() && /^\d{4}$/.test(entry.name))
  .map(entry => Number(entry.name))
  .sort((a, b) => a - b);
if (years.length === 0) throw new Error("No annual calendar folders found in data/");

// getCalendarData throws when a year folder has no adapter, so no year is skipped silently.
const calendars = await Promise.all(years.map(getCalendarData));
writeFileSync(output, buildCalendarFeed(calendars, new Date()));
