/**
 * @jest-environment node
 */

import { JSDOM } from "jsdom";
import { buildCalendar } from "../js/core/calendar.js";
import { getEventsForDate } from "../js/core/eventEngine.js";
import { getCalendarData } from "../js/data/index.js";

describe("Calendar integration", () => {
  let dom;

  beforeEach(() => {
    dom = new JSDOM('<section class="category-legend"><span>Markets</span><span>Makers &amp; artisan markets</span><span>Art markets</span><span>Fairs</span><span>Exhibitions</span><span>Pop-ups</span></section><div id="calendar"></div>');
    global.window = dom.window;
    global.document = dom.window.document;
  });

  afterEach(() => {
    dom.window.close();
    delete global.window;
    delete global.document;
  });

  test("renders all 141 events in the corrected 2026 calendar", async () => {
    buildCalendar(await getCalendarData(2026));
    expect(document.querySelectorAll(".event")).toHaveLength(141);

    const links = Array.from(document.querySelectorAll(".day a"));
    expect(links.length).toBeGreaterThan(0);
    expect(links.every(link => /^https?:\/\//.test(link.href))).toBe(true);
  });

  test("renders the 2027 calendar with confirmed Greater London event additions", async () => {
    buildCalendar(await getCalendarData(2027));

    expect(document.querySelectorAll(".month")).toHaveLength(12);
    const dayRows = Array.from(document.querySelectorAll(".day"));
    expect(dayRows.length).toBeGreaterThan(0);
    expect(dayRows.length).toBeLessThanOrEqual(365);
    expect(dayRows.every(day => day.querySelector(".event, .normal-schedules, .schedule-exception-reviews"))).toBe(true);
    expect(document.querySelectorAll(".event")).toHaveLength(627);
    const groups = [...document.querySelectorAll(".normal-schedules")];
    expect(groups.reduce((sum, group) => sum + Number(group.dataset.count), 0)).toBe(24368);
    expect(groups.every(group => !group.open)).toBe(true);

    const eventLabels = Array.from(document.querySelectorAll(".event"))
      .map(event => event.textContent);

    expect(eventLabels.filter(label => label.includes("Crook Log Antique & Collectors Fair"))).toHaveLength(4);
    expect(eventLabels.filter(label => label.includes("Hall Place Farmers' Market"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Judy's"))).toHaveLength(15);
    expect(eventLabels.filter(label => label.includes("Judy's Hyde Park Twilight Market"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Ealing Record Fair"))).toHaveLength(12);
    expect(eventLabels.filter(label => label.includes("London Coin & Banknote Fair"))).toHaveLength(5);
    expect(eventLabels.filter(label => label.includes("London Comic Mart & London Pop & Collectibles Market"))).toHaveLength(7);
    expect(eventLabels.filter(label => label.includes("Age Exchange Monthly Book Sale"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("VIP Record Fair Russell Square"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Adventure Travel Show & Gravel and Adventure Bike Expo"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Destinations: The Holiday & Travel Show"))).toHaveLength(4);
    expect(eventLabels.filter(label => label.includes("Fresh: Art Fair Alexandra Palace"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("London Film Fair"))).toHaveLength(5);
    expect(eventLabels.filter(label => label.includes("MegaCon Live London"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Thamesmead Model Railway Exhibition"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Canary Wharf Winter Lights"))).toHaveLength(12);
    expect(eventLabels.filter(label => label.includes("Go East Vintage & Creatives Market"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Myddleton Road Market"))).toHaveLength(5);
    expect(eventLabels.filter(label => label.includes("Salad Days Small Business Sample Sale"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Ultimate Snowdrop Sale"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("The Little Children's Market — Enfield Nearly New Sale"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("New Year Wedding Showcase — Old Marylebone Town Hall"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Hampstead and Regents Park Wedding Fair"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Hackney Flea Market"))).toHaveLength(22);
    expect(eventLabels.filter(label => label.includes("Big South London Flea"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Peckham Salvage Yard"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Drumsheds Flea"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Under the Flyover Flea"))).toHaveLength(4);
    expect(eventLabels.filter(label => label.includes("Walthamstow Flea Market"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Hyde Park Winter Wonderland"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("King's Cross Winter Market"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Kingston Christmas Market"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Leicester Square Christmas Market & Skate Leicester Square"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Christmas in Trafalgar Square"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Winter by the River"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Southbank Centre Winter Market"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Southbank Centre Winter Light"))).toHaveLength(10);
    expect(eventLabels.filter(label => label.includes("Tilda Asiana Bridal Show London"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("London New Year's Day Parade"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Frock Me! Chelsea"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Frock Me! Kensington"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Frock Me! Victoria"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Card Market London"))).toHaveLength(2);
    expect(eventLabels.filter(label => label.includes("Hugglets Winter BearFest & BLYTHE & friends"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Independent Ceramics Market"))).toHaveLength(5);
    expect(eventLabels.some(label => label.includes("Local Makers Market"))).toBe(true);
    expect(eventLabels.some(label => label.includes("Art | Chiswick High Road"))).toBe(false);
    expect(eventLabels.some(label => label.includes("W4 Art & Design Winter Fair"))).toBe(false);
    expect(eventLabels.filter(label => label.includes("Spitalfields Arts Market"))).toHaveLength(30);
    expect(eventLabels.filter(label => label.includes("Guildhall Inter-Livery Pancake Races"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("London Bookshop Crawl — Book Swap at the Feminist Library"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Imagine — Little Readers’ Story Nook"))).toHaveLength(3);
    expect(eventLabels.filter(label => label.includes("Imagine — Giant Chalkboard"))).toHaveLength(9);
    expect(eventLabels.filter(label => label.includes("Imagine — The Many: Family Trail"))).toHaveLength(7);
    expect(document.querySelectorAll('.event[data-category="exhibitions"]')).toHaveLength(95);
    expect(eventLabels.filter(label => label.includes("LOANHOOD Barking & Dagenham Clothes Swap"))).toHaveLength(1);
    expect(eventLabels.filter(label => label.includes("Open Art Show"))).toHaveLength(6);
  });

  test("renders all six category labels", async () => {
    buildCalendar(await getCalendarData(2027));
    expect(document.querySelectorAll(".category-legend span")).toHaveLength(6);
  });

  test("excludes The Food Market on the Sunday after Christmas in both years", async () => {
    const calendar2026 = await getCalendarData(2026);
    const calendar2027 = await getCalendarData(2027);
    const closures = [
      [new Date(2026, 11, 27), calendar2026],
      [new Date(2027, 11, 26), calendar2027]
    ];
    closures.forEach(([date, calendar]) => {
      expect(getEventsForDate(date, calendar)
        .some(event => event.name === "The Food Market")).toBe(false);
    });
  });

  test("excludes The Food Market on Easter Sunday 2027 under the organiser's policy", async () => {
    const calendarData = await getCalendarData(2027);
    const easterSunday = new Date(2027, 2, 28);
    const previousSunday = new Date(2027, 2, 21);

    expect(getEventsForDate(easterSunday, calendarData)
      .some(event => event.name === "The Food Market")).toBe(false);
    expect(getEventsForDate(previousSunday, calendarData)
      .some(event => event.name === "The Food Market")).toBe(true);
  });
});
