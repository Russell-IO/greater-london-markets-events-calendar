import { getEventsForDate } from "../js/core/eventEngine.js";
import { calendarData } from "../js/data/2027/calendar.js";
import { eventCatalog } from "../js/data/eventCatalog.js";

const datesBetween = (first, last) => {
  const dates = [];
  const current = new Date(`${first}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);

  while (current <= end) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
};

// This fixture is intentionally independent of the schedule data. It records
// every individually announced 2027 date, so an accidental omission or extra
// date in calendar.js fails the test rather than merely changing a total.
const expectedDatesByEventId = {
  imagineSouthbankStoryNook: ["2027-02-10","2027-02-11","2027-02-12"],
  imagineSouthbankChalkboard: ["2027-02-12","2027-02-13","2027-02-14","2027-02-15","2027-02-16","2027-02-17","2027-02-18","2027-02-19","2027-02-20"],
  imagineSouthbankFamilyTrail: ["2027-02-13","2027-02-14","2027-02-15","2027-02-16","2027-02-17","2027-02-18","2027-02-19"],
  londonBookshopCrawlSwap: ["2027-02-13"],
  maltbyStreetMarket: ["2027-01-09"],
  oldSpitalfieldsVinylMarket: ["2027-01-01"],
  spitalfieldsArtsMarket: ["2027-03-05","2027-03-06","2027-03-07","2027-04-02","2027-04-03","2027-04-04","2027-05-07","2027-05-08","2027-05-09","2027-06-04","2027-06-05","2027-06-06","2027-07-02","2027-07-03","2027-07-04","2027-08-06","2027-08-07","2027-08-08","2027-09-03","2027-09-04","2027-09-05","2027-10-01","2027-10-02","2027-10-03","2027-11-05","2027-11-06","2027-11-07","2027-12-03","2027-12-04","2027-12-05"],
  guildhallPancakeRaces: ["2027-02-09"],
  newGamePlus: ["2027-04-16","2027-04-17"],
  bostonManorFarmers: ["2027-03-06","2027-04-03","2027-05-01","2027-06-05","2027-07-03"],
  brentfordProjectMarket: ["2027-02-27","2027-03-13","2027-03-27","2027-04-10","2027-04-24","2027-05-08","2027-05-22","2027-06-12","2027-06-26","2027-07-10","2027-07-24"],
  giantLondonFlea: ["2027-01-03","2027-02-07"],
  collectFair: ["2027-02-26","2027-02-27","2027-02-28"],
  futureIconsSelects: ["2027-05-12","2027-05-13","2027-05-14","2027-05-15"],
  flowers: ["2027-02-07","2027-03-07","2027-04-04","2027-05-02","2027-06-06","2027-07-04","2027-08-01","2027-09-05","2027-10-03","2027-11-07","2027-12-05"],
  carBoot: ["2027-02-07","2027-03-07","2027-04-04","2027-05-02","2027-06-06","2027-07-04","2027-08-01"],
  wowLondonFestival: ["2027-03-05","2027-03-06","2027-03-07"],
  southbankUnlimited: ["2027-03-17","2027-03-18","2027-03-19","2027-03-20","2027-03-21"],
  dulwichFestivalOpenHouse: ["2027-05-08","2027-05-09","2027-05-15","2027-05-16"],
  londonChineseNewYear: ["2027-02-07"],
  docklandsLunarNewYear: ["2027-02-06","2027-02-07"],
  londonGalleryWeekend: ["2027-06-04","2027-06-05","2027-06-06"],
  londonOpenGardens: ["2027-06-05","2027-06-06"],
  nottingHillCarnival: ["2027-08-28","2027-08-29","2027-08-30"],
  troopingTheColour: ["2027-06-12"],
  lordMayorsShow: ["2027-11-13"],
  prideLondonParade: ["2027-07-03"],
  crownGreyhoundWeddingFair: ["2027-03-21"],
  diyArtMarketPeckham: ["2027-02-13"],
  groundworkFlowerMarket: ["2027-02-13","2027-02-14"],
  independentSchoolsShowSpring: ["2027-03-04"],
  loanhoodBarkingClothesSwap: ["2027-01-09"],
  loanhoodNewhamClothesSwap: ["2027-03-13"],
  venue28WeddingFair: ["2027-03-14"],
  tudorBarnWeddingShowcase: ["2027-02-24"],
  wineTribeAfricanWineExhibition: ["2027-03-27"],
  parched: ["2027-09-29"],
  londonFilmComicCon: ["2027-08-14","2027-08-15"],
  londonAnimeGamingCon: ["2027-02-19","2027-02-20","2027-02-21","2027-08-27","2027-08-28","2027-08-29"],
  mcmLondonComicCon: ["2027-05-28","2027-05-29","2027-05-30","2027-10-22","2027-10-23","2027-10-24"],
  londonConcours: ["2027-06-08","2027-06-09","2027-06-10"],
  mindBodySoulExperience: ["2027-10-22","2027-10-23","2027-10-24"],
  londonFestivalRailwayModelling: ["2027-03-20","2027-03-21"],
  motorsportExpoCarCulture: ["2027-02-27","2027-02-28"],
  rhsChelseaFlowerShow: ["2027-05-18","2027-05-19","2027-05-20","2027-05-21","2027-05-22"],
  hamptonCourtFoodFestival: ["2027-08-28","2027-08-29","2027-08-30"],
  hamptonCourtFestiveFayre: ["2027-12-03","2027-12-04","2027-12-05","2027-12-10","2027-12-11","2027-12-12"],
  veganFestivalKingston: ["2027-09-18"],
  veganFestivalWalthamstow: ["2027-04-04"],
  dulwichBeerCiderFestival: ["2027-05-27","2027-05-28","2027-05-29"],
  freeFromFestivalLondon: ["2027-05-29","2027-05-30"],
  welcomeToWhisky: ["2027-02-26","2027-02-27"],
  whiskyShowLondon: ["2027-10-01","2027-10-02","2027-10-03"],
  photoLondon: ["2027-05-13","2027-05-14","2027-05-15","2027-05-16"],
  goldsmithsFair: ["2027-09-21","2027-09-22","2027-09-23","2027-09-24","2027-09-25","2027-09-26","2027-09-28","2027-09-29","2027-09-30","2027-10-01","2027-10-02","2027-10-03"],
  handmadeChelsea: ["2027-11-11","2027-11-12","2027-11-13"],
  crouchEndOpenStudios: ["2027-05-15","2027-05-16"],
  secondFloorDeptford: ["2027-05-15","2027-05-16"],
  chelseaRareBookFair: ["2027-10-29","2027-10-30"],
  stampexInternational: ["2027-10-20","2027-10-21","2027-10-22","2027-10-23"],
  stPatricksFestival: ["2027-03-14"],
  vaisakhiSquare: ["2027-04-17"],
  eidSquare: ["2027-05-22"],
  blackOnSquare: ["2027-09-04"],
  greatExhibitionRoadFestival: ["2027-06-19","2027-06-20"],
  nmmLunarNewYear: ["2027-02-13"],
  nmmOutAtSea: ["2027-02-20"],
  samiNationalDay: ["2027-02-06"],
  barnesFair: ["2027-07-10"],
  hamFair: ["2027-06-12"],
  danishFair: ["2027-05-22"],
  richmondMayCraftFair: ["2027-05-08"],
  slcNewCross: ["2027-03-07"],
  slcMansion: ["2027-03-29","2027-05-03","2027-05-31","2027-07-18","2027-08-30"],
  slcDulwich: ["2027-06-20"],
  slcCatford: ["2027-10-16","2027-10-17"],
  classicCarBootKingsCross: ["2027-04-24","2027-04-25"],
  wimbledonHomesAntiques: ["2027-04-04","2027-05-02","2027-06-20","2027-07-18","2027-08-15","2027-09-05"],
  wembleyAntiques: ["2027-04-04"],
  antiqueDollBearToy: ["2027-10-10"],
  londonAntiqueTextile: ["2027-10-17"],
  babyShowLondon: ["2027-03-05","2027-03-06","2027-03-07","2027-10-22","2027-10-23","2027-10-24"],
  moveIt: ["2027-03-19","2027-03-20","2027-03-21"],
  nationalWeddingShow: ["2027-04-10","2027-04-11"],
  grandDesignsLive: ["2027-04-30","2027-05-01","2027-05-02","2027-05-03"],
  idealHomeShow: ["2027-04-02","2027-04-03","2027-04-04","2027-04-05","2027-04-06","2027-04-07","2027-04-08","2027-04-09","2027-04-10","2027-04-11"],
  photographyVideoShow: ["2027-03-13","2027-03-14","2027-03-15","2027-03-16"],
  londonCardShowXL: ["2027-04-16","2027-04-17","2027-04-18"],
  londonGamingMarket: ["2027-04-18"],
  ceramicArtLondon: ["2027-05-06","2027-05-07","2027-05-08","2027-05-09"],
  handmadeHighgate: ["2027-04-23","2027-04-24","2027-04-25","2027-11-19","2027-11-20","2027-11-21","2027-11-26","2027-11-27","2027-11-28"],
  firstsLondon: ["2027-05-20","2027-05-21","2027-05-22","2027-05-23"],
  pbfaLondonRareBook: ["2027-05-22","2027-05-23"],
  highgatePlantFair: ["2027-04-24"],
  gardenMuseumPlantFair: ["2027-04-11"],
  wimbledonArtFair: ["2027-05-13","2027-05-14","2027-05-15","2027-05-16"],
  artistsAtHome: ["2027-06-18","2027-06-19","2027-06-20"],
  thamesSideWoolwich: ["2027-06-05","2027-06-06"],
  surbitonFarmersMarket: ["2027-01-16"],
  listedPropertyShow: ["2027-02-05","2027-02-06"],
  creativeMileLove: ["2027-02-13","2027-02-14"],
  kewOrchids: datesBetween("2027-02-06","2027-03-14"),
  kewOrchidsAfterHours: ["2027-02-12","2027-02-13","2027-02-19","2027-02-20","2027-02-26","2027-02-27"],
  frockMeChelsea: ["2027-02-07","2027-04-11","2027-05-09"],
  frockMeKensington: ["2027-03-14"],
  frockMeVictoria: ["2027-06-06"],
  cardMarketLondon: ["2027-02-21","2027-10-31"],
  huggletsBearFest: ["2027-02-28"],
  independentCeramicsPeckham: ["2027-02-14","2027-09-11","2027-09-12","2027-12-04","2027-12-05"],
  hackneyFlea: ["2027-01-09","2027-01-10","2027-02-13","2027-02-14","2027-03-13","2027-03-14","2027-04-03","2027-04-04","2027-05-08","2027-05-09","2027-06-12","2027-06-13","2027-07-10","2027-07-11","2027-08-28","2027-08-29","2027-09-11","2027-09-12","2027-10-16","2027-10-17","2027-11-27","2027-11-28"],
  bigSouthLondonFlea: ["2027-01-16","2027-04-10","2027-10-23"],
  peckhamSalvageYard: ["2027-01-17","2027-04-11","2027-10-24"],
  drumshedsFlea: ["2027-06-06","2027-09-26"],
  underFlyoverFlea: ["2027-05-01","2027-06-19","2027-08-07","2027-09-18"],
  walthamstowFlea: ["2027-07-18","2027-10-03"],
  hydeParkWinterWonderland: ["2027-01-01","2027-01-02","2027-01-03"],
  kingsCrossWinterMarket: ["2027-01-02","2027-01-03"],
  kingstonChristmasMarket: ["2027-01-01","2027-01-02","2027-01-03"],
  leicesterSquareChristmasMarket: ["2027-01-01","2027-01-02","2027-01-03"],
  trafalgarChristmasMarket: ["2027-01-01","2027-01-02","2027-01-03"],
  winterByRiver: ["2027-01-01","2027-01-02","2027-01-03"],
  southbankWinterMarket: ["2027-01-02"],
  southbankWinterLight: ["2027-01-01","2027-01-02","2027-01-03","2027-01-04","2027-01-05","2027-01-06","2027-01-07","2027-01-08","2027-01-09","2027-01-10"],
  asianaBridalShow: ["2027-01-31"],
  londonParade: ["2027-01-01"],
  goEastVintage: ["2027-01-23"],
  myddletonRoadMarket: ["2027-01-02","2027-02-07","2027-03-07","2027-04-04","2027-05-02"],
  saladDaysSampleSale: ["2027-01-30","2027-01-31"],
  ultimateSnowdropSale: ["2027-01-30"],
  littleChildrensMarketEnfield: ["2027-01-23"],
  oldMaryleboneWeddingShowcase: ["2027-01-16"],
  hampsteadRegentsWeddingFair: ["2027-01-31"],
  adventureTravelShow: ["2027-01-09","2027-01-10"],
  destinationsTravelShow: ["2027-01-28","2027-01-29","2027-01-30","2027-01-31"],
  freshArtFair: ["2027-01-29","2027-01-30","2027-01-31"],
  londonFilmFair: ["2027-01-24","2027-04-04","2027-06-06","2027-09-05","2027-11-07"],
  megaConLiveLondon: ["2027-01-23","2027-01-24"],
  thamesmeadModelRailway: ["2027-01-30","2027-01-31"],
  canaryWharfWinterLights: ["2027-01-19","2027-01-20","2027-01-21","2027-01-22","2027-01-23","2027-01-24","2027-01-25","2027-01-26","2027-01-27","2027-01-28","2027-01-29","2027-01-30"],
  ealingRecordFair: ["2027-02-13","2027-03-13","2027-04-24","2027-05-15","2027-06-12","2027-07-24","2027-08-21","2027-09-18","2027-10-30","2027-11-20","2027-12-11","2027-12-18"],
  londonCoinFair: ["2027-02-06","2027-04-03","2027-06-05","2027-09-04","2027-11-06"],
  londonComicMart: ["2027-01-31","2027-03-21","2027-05-09","2027-06-20","2027-08-08","2027-10-24","2027-12-05"],
  ageExchangeBookSale: ["2027-01-09","2027-02-06"],
  vipRecordRussellSquare: ["2027-03-14","2027-10-10"],
  vipRecordVictoria: ["2027-01-30","2027-04-10","2027-09-04","2027-11-27"],
  vipRecordWembley: ["2027-04-18"],
  judysMarylebone: ["2027-01-16","2027-04-17"],
  judysEastLondon: ["2027-01-17"],
  judysHampstead: ["2027-01-23"],
  judysHydePark: ["2027-01-29","2027-01-30","2027-03-20","2027-05-08"],
  judysCrouchEnd: ["2027-01-31","2027-04-11"],
  judysBlackheath: ["2027-02-13"],
  judysBattersea: ["2027-02-14"],
  judysChelsea: ["2027-02-21"],
  judysWandsworth: ["2027-02-28"],
  judysRegentsPark: ["2027-03-06"],
  crookLogAntiques: ["2027-01-10", "2027-03-07", "2027-05-09", "2027-10-03"],
  hallPlaceFarmers: ["2027-01-03", "2027-02-07"],
  londonArtFair: datesBetween("2027-01-20", "2027-01-24"),
  decorativeFair: [
    ...datesBetween("2027-01-19", "2027-01-24"),
    ...datesBetween("2027-05-11", "2027-05-16"),
    ...datesBetween("2027-09-28", "2027-10-03")
  ],
  adamsAntiques: [
    "2027-01-24", "2027-02-28", "2027-03-21", "2027-04-18",
    "2027-05-16", "2027-06-13", "2027-07-04", "2027-09-12",
    "2027-10-03", "2027-11-07", "2027-12-12"
  ],
  openArtShow: datesBetween("2027-02-04", "2027-02-09"),
  localMakers: [
    "2027-02-06", "2027-02-07", "2027-04-03", "2027-05-01",
    "2027-06-05", "2027-07-03", "2027-08-07", "2027-09-04",
    "2027-11-20", "2027-11-21", "2027-11-27"
  ],
  affordableArtFair: [
    ...datesBetween("2027-03-03", "2027-03-07"),
    ...datesBetween("2027-05-05", "2027-05-09"),
    ...datesBetween("2027-10-13", "2027-10-17")
  ],
  cadaFair: datesBetween("2027-03-18", "2027-03-21"),
  londonCoffeeFestival: datesBetween("2027-05-15", "2027-05-16"),
  foodiesFestival: datesBetween("2027-05-29", "2027-05-31"),
  kensingtonAntiques: ["2027-05-30"],
  treasureHouseFair: datesBetween("2027-06-23", "2027-06-29"),
  britishArtFair: datesBetween("2027-09-23", "2027-09-26"),
  spiritOfChristmas: datesBetween("2027-11-01", "2027-11-07")
};

const expectedPairs = Object.entries(expectedDatesByEventId)
  .flatMap(([eventId, dates]) => dates.map(date => `${date}|${eventId}`))
  .sort();

const asLocalDate = date => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
};

describe("Greater London 2027 individually announced events", () => {
  test("contains exactly the independently recorded dates for every event series", () => {
    const actualPairs = calendarData.individualEvents
      .map(event => `${event.date}|${event.eventId}`)
      .sort();

    expect(calendarData.individualEvents).toHaveLength(627);
    expect(actualPairs).toEqual(expectedPairs);
  });

  test("has valid 2027 dates, known catalogue IDs and no duplicate event/date pairs", () => {
    const pairs = calendarData.individualEvents.map(event => `${event.date}|${event.eventId}`);

    calendarData.individualEvents.forEach(event => {
      expect(event.date).toMatch(/^2027-\d{2}-\d{2}$/);
      expect(new Date(`${event.date}T00:00:00Z`).toISOString().slice(0, 10))
        .toBe(event.date);
      expect(eventCatalog[event.eventId]).toBeDefined();
    });

    expect(new Set(pairs).size).toBe(pairs.length);
  });

  test("defines complete Greater London catalogue metadata for every included series", () => {
    const allowedCategories = new Set([
      "markets",
      "makers-artisan",
      "art-markets",
      "fairs",
      "exhibitions",
      "pop-ups"
    ]);

    Object.keys(expectedDatesByEventId).forEach(eventId => {
      const entry = eventCatalog[eventId];

      expect(entry).toBeDefined();
      expect(entry.area).toBe(["flowers", "carBoot"].includes(eventId) ? "chiswick" : "london");
      expect(entry.name).toEqual(expect.any(String));
      expect(entry.category).toBeDefined();
      expect(allowedCategories.has(entry.category)).toBe(true);
      expect(entry.class).toEqual(expect.any(String));
      expect(entry.link).toMatch(/^https?:\/\//);
    });
  });

  test("resolves every scheduled occurrence with its expected public-facing details", () => {
    calendarData.individualEvents.forEach(scheduledEvent => {
      const defaults = eventCatalog[scheduledEvent.eventId];
      const overrides = scheduledEvent.overrides || {};
      const expectedName = overrides.name || defaults.name;
      const expectedLocation = overrides.location || defaults.location;
      const expectedTime = overrides.time ?? defaults.time;
      const events = getEventsForDate(asLocalDate(scheduledEvent.date), calendarData);
      const matches = events.filter(event => event.name === expectedName);

      expect(matches).toHaveLength(1);
      expect(matches[0]).toMatchObject({
        name: expectedName,
        area: ["flowers", "carBoot"].includes(scheduledEvent.eventId) ? "chiswick" : "london",
        category: defaults.category,
        class: defaults.class,
        location: expectedLocation,
        link: overrides.link ?? defaults.link
      });

      if (expectedTime === undefined) {
        expect(matches[0]).not.toHaveProperty("time");
      } else {
        expect(matches[0].time).toBe(expectedTime);
      }
    });
  });

  test("does not invent opening hours for entries whose organisers have not published them", () => {
    const noPublishedHours = [
      ["2027-01-09", "Age Exchange Monthly Book Sale"],
      ["2027-02-06", "Age Exchange Monthly Book Sale"],
      ["2027-03-07", "Crook Log Antique & Collectors Fair"],
      ["2027-05-09", "Crook Log Antique & Collectors Fair"],
      ["2027-10-03", "Crook Log Antique & Collectors Fair"],
      ["2027-03-03", "Affordable Art Fair – Battersea Spring"],
      ["2027-05-05", "Affordable Art Fair – Hampstead"],
      ["2027-05-11", "The Decorative Fair – Spring"],
      ["2027-09-23", "British Art Fair"],
      ["2027-11-01", "Spirit of Christmas Fair"]
    ];

    noPublishedHours.forEach(([date, name]) => {
      const event = getEventsForDate(asLocalDate(date), calendarData)
        .find(item => item.name === name);
      expect(event).toBeDefined();
      expect(event).not.toHaveProperty("time");
    });
  });
});
