import { getEventsForDate, getNormalScheduleEvents } from "../js/core/eventEngine.js";
import { buildCalendar } from "../js/core/calendar.js";
import { calendarData } from "../js/data/2027/calendar.js";
const expected = {
  maidaHillMarket: 102,
  barkingMarket: 252,
  brixtonVillageMarketRow: 355,
  chaltonStreetMarket: 155,
  duckPond: 12,
  carBoot: 4,
  antiques: 12,
  cheese: 12,
  foodSt: 11,
  foodMarket: 50,
  "actonGeneralMarket": 188,
  "canopyMarket": 154,
  "canopyStreetFood": 104,
  "sevenSistersMarket": 360,
  "capitalCarbootSunday": 48,
  "stepneyCityFarmFarmersMarket": 51,
  "stokeNewingtonFarmersMarket": 50,
  "elephantPassageLatinAmericanMarket": 51,
  "southHarrowIndoorMarket": 311,
  "boroughMarket": 310,
  "portobelloRoadMarket": 103,
  "calthorpeFleaMarket": 12,
  "chingfordSaturdayMarket": 12,
  "westGreenMarket": 12,
  "walthamstowSaturdaySocial": 51,
  "southWoodfordMarket": 12,
  "wansteadMarket": 11,
  "ruislipDuckPondMarket": 23,
  "urbanMakersSpitalfields": 52,
  "greenwichMarket": 358,
  "oldSpitalfieldsDailyMarket": 310,
  "oldSpitalfieldsAntiquesMarket": 52,
  "oldSpitalfieldsVinylMarket": 23,
  "petticoatLaneStreetFood": 260,
  "northEndRoadMarket": 311,
  "rathboneMarket": 207,
  "maltbyStreetMarket": 99,
  "coventGardenAppleMarket": 362,
  "coventGardenEastColonnadeMarket": 362,
  "richmondDuckPondMarket": 102,
  "islingtonSquareSaturdayMarket": 51,
  "leadenhallStreetFoodLunch": 156,
  "fleaLondonHackneyBridge": 26,
  "elthamProducersMarket": 22,
  "royalArsenalProducersMarket": 22,
  "kidbrookeVillageMarket": 11,
  "hamParadeMarket": 11,
  "kewVillageMarket": 11,
  "surbitonFarmersMarket": 11,
  "princessMayCarBoot": 102,
  "stAugustinesCarBoot": 51,
  "crystalPalaceCarBoot": 52,
  "hampsteadSaturdayIndoorMarket": 51,
  "hampsteadCommunityMarket": 362,
  "netilMarket": 362,
  "rupertStreetMarket": 311,
  "portobelloGreenMarket": 152,
  "romfordMarket": 155,
  "alexandraPalaceFarmersMarket": 51,
  "westernInternationalSundayMarket": 51,
  "hounslowWestMarketCarBoot": 102,
  "vennStreetMarket": 51,
  "victoriaParkMarket": 51,
  "woodStreetIndoorMarket": 259,
  "surreyStreetMarket": 362,
  "tachbrookStreetMarket": 311,
  "struttonGroundMarket": 260,
  "whitecrossStreetMarket": 260,
  "lowerMarshMarket": 260,
  "stJamesStreetFoodMarket": 253,
  "shepherdsBushMarket": 304,
  "ryeLaneIndoorMarket": 362,
  "telegraphHillMarket": 51,
  "earlhamStreetMarket": 311,
  "goodgePlaceMarket": 260,
  "invernessStreetMarket": 362,
  "leatherLaneMarket": 260,
  "plenderStreetMarket": 311,
  "queensCrescentMarket": 103,
  "swissCottageMarket": 259,
  "ridleyRoadMarket": 305,
  "hoxtonStreetMarket": 51,
  "ridleyRoadSundayCollective": 51,
  "stratfordIndoorMarket": 362,
  "stratfordOutdoorMarket": 310,
  "theGroveMarket": 259,
  "walthamstowMarket": 259,
  "walthamstowSundaySocialMarket": 51,
  "lloydParkMarket": 102,
  "dealPorterSquareMarket": 362,
  "northCrossRoadMarket": 51,
  "lewishamMarket": 362,
  "hornimanMarket": 51,
  "herneHillMarket": 51,
  "ovalFarmersMarket": 51,
  "primroseHillFoodMarket": 51,
  "newAddingtonMarket": 104,
  "graysAntiqueMarket": 253,
  "jubileeMarket": 362,
  "queensMarket": 207,
  "queensSquareMarket": 310,
  "queensSundayMarket": 51,
  "pilgrimsWayMarket": 362,
  "kellandRoadMarket": 207,
  "woodgrangeMarket": 51,
  "lfmBalham": 51,
  "lfmBlackheath": 51,
  "lfmBloomsburyLunch": 104,
  "lfmEaling": 51,
  "lfmHighburyFields": 51,
  "lfmHighStreetKensington": 51,
  "lfmIslington": 51,
  "lfmMarylebone": 51,
  "lfmNottingHill": 51,
  "lfmParliamentHill": 51,
  "lfmPimlicoRoad": 51,
  "lfmQueensPark": 51,
  "lfmSouthKensington": 51,
  "lfmSwissCottage": 52,
  "lfmTwickenham": 51,
  "lfmWalthamstow": 51,
  "lfmWestHampstead": 51,
  "lfmWestminsterBridgeLunch": 52,
  "lfmWimbledon": 51,
  "fulhamFarmersMarket": 51,
  "barnesFarmers": 51,
  "brookGreenFarmers": 51,
  "bermondseyAntiqueMarket": 52,
  "alfiesAntiques": 259,
  "berwickStreetMarket": 311,
  "broadwayMarket": 102,
  "blueMarket": 311,
  "archwayMarket": 51,
  "camdenPassageMarket": 103,
  "chapelMarket": 310,
  "exmouthMarket": 260,
  "nagsHeadIndoorMarket": 362,
  "stroudGreenMarket": 51,
  "tufnellParkMarket": 51,
  "brickLaneStreetMarket": 51,
  "columbiaRoadFlowerMarket": 51,
  "petticoatLaneMarket": 51,
  "whitechapelMarket": 311,
  "chrispStreetMarket": 311,
  "romanRoadMarket": 155,
  "romanRoadSquareMarket": 311,
  "watneyMarket": 311,
  "bethnalGreenMarket": 311,
  "catfordMarket": 311,
  "deptfordMarket": 155,
  "brockleyMarket": 51,
  "beckenhamPlaceFarmers": 51,
  "eastStreetMarket": 310,
  "camberwellGreenMarket": 51,
  "churchStreetMarket": 311,
  "chatsworthRoadMarket": 51,
  "bromleyCharterMarket": 155,
  "enfieldMarket": 155,
  "crystalPalaceFoodMarket": 51,
  "beresfordSquareMarket": 362,
  "camdenMarket": 364
};
const names = {
  maidaHillMarket: "Maida Hill Market",
  barkingMarket: "Barking Market",
  brixtonVillageMarketRow: "Brixton Village / Market Row",
  chaltonStreetMarket: "Chalton Street Market (Mon/Tue trial — check council)",
  duckPond: "Duck Pond",
  carBoot: "Car Boot Sale",
  antiques: "Antiques",
  cheese: "Cheese",
  foodSt: "FoodSt",
  foodMarket: "The Food Market",
  "actonGeneralMarket": "Acton Market",
  "canopyMarket": "Canopy Market — full market",
  "canopyStreetFood": "Canopy Market — street food only",
  "sevenSistersMarket": "Seven Sisters Market",
  "capitalCarbootSunday": "Capital Carboot Sale — Sunday",
  "stepneyCityFarmFarmersMarket": "Stepney City Farm Farmers' Market",
  "stokeNewingtonFarmersMarket": "Stoke Newington Farmers' Market",
  "elephantPassageLatinAmericanMarket": "Elephant Passage Latin American Market",
  "southHarrowIndoorMarket": "South Harrow Indoor Market",
  "boroughMarket": "Borough Market",
  "portobelloRoadMarket": "Portobello Road Market — full street market",
  "calthorpeFleaMarket": "Calthorpe's Flea Market",
  "chingfordSaturdayMarket": "North Chingford Village Market",
  "westGreenMarket": "West Green Market",
  "walthamstowSaturdaySocial": "Walthamstow Saturday Social Food Market",
  "southWoodfordMarket": "South Woodford Market",
  "wansteadMarket": "Wanstead Market",
  "ruislipDuckPondMarket": "Ruislip Duck Pond Market",
  "urbanMakersSpitalfields": "Urban Makers at Old Spitalfields Market",
  "greenwichMarket": "Greenwich Market",
  "oldSpitalfieldsDailyMarket": "Old Spitalfields Daily Market",
  "oldSpitalfieldsAntiquesMarket": "Old Spitalfields Antiques Market",
  "oldSpitalfieldsVinylMarket": "Old Spitalfields Vinyl Market",
  "petticoatLaneStreetFood": "Petticoat Lane Street Food",
  "northEndRoadMarket": "North End Road Outdoor Market",
  "rathboneMarket": "Rathbone Market",
  "maltbyStreetMarket": "Maltby Street Market",
  "coventGardenAppleMarket": "Apple Market (Covent Garden)",
  "coventGardenEastColonnadeMarket": "East Colonnade Market (Covent Garden)",
  "richmondDuckPondMarket": "Richmond Duck Pond Market",
  "islingtonSquareSaturdayMarket": "Islington Square Saturday Market",
  "leadenhallStreetFoodLunch": "Trash & Treasure Street Food Lunchtimes",
  "fleaLondonHackneyBridge": "Flea London at Hackney Bridge",
  "elthamProducersMarket": "Eltham Producers' Market",
  "royalArsenalProducersMarket": "Royal Arsenal Producers Market",
  "kidbrookeVillageMarket": "Kidbrooke Village Sunday Market",
  "hamParadeMarket": "Ham Parade Market",
  "kewVillageMarket": "Kew Village Market",
  "surbitonFarmersMarket": "Surbiton Farmers' Market",
  "princessMayCarBoot": "Princess May School Car Boot",
  "stAugustinesCarBoot": "St Augustine's School Car Boot",
  "crystalPalaceCarBoot": "Crystal Palace Car Boot Sale",
  "hampsteadSaturdayIndoorMarket": "Hampstead Saturday Indoor Market",
  "hampsteadCommunityMarket": "Hampstead Community Market",
  "netilMarket": "Netil Market",
  "rupertStreetMarket": "Rupert Street Market",
  "portobelloGreenMarket": "Portobello Green Market",
  "romfordMarket": "Romford Market",
  "alexandraPalaceFarmersMarket": "Alexandra Palace Farmers' Market",
  "westernInternationalSundayMarket": "Western International Sunday Market",
  "hounslowWestMarketCarBoot": "Hounslow West Market and Car Boot",
  "vennStreetMarket": "Venn Street Market",
  "victoriaParkMarket": "Victoria Park Market",
  "woodStreetIndoorMarket": "Wood Street Indoor Market",
  "surreyStreetMarket": "Surrey Street Market",
  "tachbrookStreetMarket": "Tachbrook Street Market",
  "struttonGroundMarket": "Strutton Ground Market",
  "whitecrossStreetMarket": "Whitecross Street Market",
  "lowerMarshMarket": "Lower Marsh Market",
  "stJamesStreetFoodMarket": "St James's Piccadilly Street Food Market",
  "shepherdsBushMarket": "Shepherd's Bush Market",
  "ryeLaneIndoorMarket": "Rye Lane Market (indoor)",
  "telegraphHillMarket": "Telegraph Hill Market",
  "earlhamStreetMarket": "Earlham Street Market",
  "goodgePlaceMarket": "Goodge Place Market",
  "invernessStreetMarket": "Inverness Street Market",
  "leatherLaneMarket": "Leather Lane Market",
  "plenderStreetMarket": "Plender Street Market",
  "queensCrescentMarket": "Queen's Crescent Market",
  "swissCottageMarket": "Swiss Cottage Market",
  "ridleyRoadMarket": "Ridley Road Market",
  "hoxtonStreetMarket": "Hoxton Street Market",
  "ridleyRoadSundayCollective": "Ridley Road Sunday Collective",
  "stratfordIndoorMarket": "Stratford Indoor Market",
  "stratfordOutdoorMarket": "Stratford Outdoor Market",
  "theGroveMarket": "The Grove Market",
  "walthamstowMarket": "Walthamstow Market",
  "walthamstowSundaySocialMarket": "Walthamstow Sunday Social Market",
  "lloydParkMarket": "Lloyd Park Market (Sunday: hot food stalls only)",
  "dealPorterSquareMarket": "Deal Porter Square Market",
  "northCrossRoadMarket": "North Cross Road Market",
  "lewishamMarket": "Lewisham Market",
  "hornimanMarket": "Horniman Market",
  "herneHillMarket": "Herne Hill Market",
  "ovalFarmersMarket": "Oval Farmers' Market",
  "primroseHillFoodMarket": "Primrose Hill Food Market",
  "newAddingtonMarket": "New Addington Market",
  "graysAntiqueMarket": "Grays Antique Market",
  "jubileeMarket": "Jubilee Market",
  "queensMarket": "Queen's Market",
  "queensSquareMarket": "Queens Square Market",
  "queensSundayMarket": "Queen's Sunday Market",
  "pilgrimsWayMarket": "Pilgrim's Way Market",
  "kellandRoadMarket": "Kelland Road Market",
  "woodgrangeMarket": "Woodgrange Market",
  "lfmBalham": "Balham Farmers' Market",
  "lfmBlackheath": "Blackheath Farmers' Market",
  "lfmBloomsburyLunch": "Bloomsbury Lunch Farmers' Market",
  "lfmEaling": "Ealing Farmers' Market",
  "lfmHighburyFields": "Highbury Fields Farmers' Market",
  "lfmHighStreetKensington": "High Street Kensington Farmers' Market",
  "lfmIslington": "Islington Farmers' Market",
  "lfmMarylebone": "Marylebone Farmers' Market",
  "lfmNottingHill": "Notting Hill Farmers' Market",
  "lfmParliamentHill": "Parliament Hill Farmers' Market",
  "lfmPimlicoRoad": "Pimlico Road Farmers' Market",
  "lfmQueensPark": "Queens Park Farmers' Market",
  "lfmSouthKensington": "South Kensington Farmers' Market",
  "lfmSwissCottage": "Swiss Cottage Farmers' Market",
  "lfmTwickenham": "Twickenham Farmers' Market",
  "lfmWalthamstow": "Walthamstow Farmers' Market",
  "lfmWestHampstead": "West Hampstead Farmers' Market",
  "lfmWestminsterBridgeLunch": "Westminster Bridge Lunch Farmers' Market",
  "lfmWimbledon": "Wimbledon Farmers' Market",
  "fulhamFarmersMarket": "Fulham Farmers' Market",
  "barnesFarmers": "Barnes Farmers Market",
  "brookGreenFarmers": "Brook Green Farmers Market",
  "bermondseyAntiqueMarket": "Bermondsey Antique Market",
  "alfiesAntiques": "Alfies Antique Market",
  "berwickStreetMarket": "Berwick Street Market",
  "broadwayMarket": "Broadway Market",
  "blueMarket": "The Blue Market",
  "archwayMarket": "Archway Market",
  "camdenPassageMarket": "Camden Passage Market",
  "chapelMarket": "Chapel Market",
  "exmouthMarket": "Exmouth Market",
  "nagsHeadIndoorMarket": "Nag's Head Indoor Market",
  "stroudGreenMarket": "Stroud Green Market",
  "tufnellParkMarket": "Tufnell Park Market",
  "brickLaneStreetMarket": "Brick Lane Sunday Market",
  "columbiaRoadFlowerMarket": "Columbia Road Flower Market",
  "petticoatLaneMarket": "Petticoat Lane Market",
  "whitechapelMarket": "Whitechapel Market",
  "chrispStreetMarket": "Chrisp Street Market",
  "romanRoadMarket": "Roman Road Market",
  "romanRoadSquareMarket": "Roman Road Square Market",
  "watneyMarket": "Watney Market",
  "bethnalGreenMarket": "Bethnal Green Market",
  "catfordMarket": "Catford Market",
  "deptfordMarket": "Deptford Market",
  "brockleyMarket": "Brockley Market",
  "beckenhamPlaceFarmers": "Food & Farmers Market at Beckenham Place Park",
  "eastStreetMarket": "East Street Market",
  "camberwellGreenMarket": "Camberwell Green Market",
  "churchStreetMarket": "Church Street Market",
  "chatsworthRoadMarket": "Chatsworth Road Market",
  "bromleyCharterMarket": "Bromley Charter Market",
  "enfieldMarket": "Enfield Market",
  "crystalPalaceFoodMarket": "Crystal Palace Food Market",
  "beresfordSquareMarket": "Beresford Square Market",
  "camdenMarket": "Camden Market"
};
const date = (m,d) => new Date(2027,m-1,d);
const rule = { eventId: "barnesFarmers", days: {6:{opens:"08:30",closes:"14:00"}} };
const data = (normalSchedules, individualEvents=[]) => ({year:2027, monthlyEvents:[], weeklyEvents:[], normalSchedules, individualEvents});
describe("normal schedules: validation and independent publication assertions", () => {
  test("matches only source-supported weekday patterns; no duplicate names per day", () => {
    const counts = Object.fromEntries(Object.keys(names).map(id=>[id,0]));
    for (let i=0;i<365;i++) {
      const events = getNormalScheduleEvents(new Date(2027,0,1+i),calendarData);
      expect(new Set(events.map(e=>e.name)).size).toBe(events.length);
      for(const event of events) {
        expect(event.scheduleStatus).toBe("normal");
        const id = Object.keys(names).find(id=>names[id]===event.name);
        expect(id).toBeDefined();
        counts[id]++;
      }
    }
    expect(counts).toEqual(expected);
  });
  test("weekend and weekday-specific hours, approximate closing and holidays", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,6),"Broadway Market").time).toBe("09:00–17:00");
    expect(find(date(2,7),"Broadway Market").time).toBe("10:00–17:00");
    expect(find(date(2,5),"Broadway Market")).toBeUndefined();
    expect(find(date(2,3),"Camden Passage Market").time).toBe("08:00–17:00 (approximate)");
    expect(find(date(2,1),"Nag's Head Indoor Market").time).toBe("08:00–20:30");
    expect(find(date(2,5),"Nag's Head Indoor Market").time).toBe("08:00–22:30");
    expect(find(date(2,7),"Nag's Head Indoor Market").time).toBe("08:00–20:00");
    expect(getNormalScheduleEvents(date(12,25),calendarData)).toEqual([]);
    for(const d of [date(1,1),date(12,26)]) expect(getNormalScheduleEvents(d,calendarData).map(e=>e.name).sort()).toEqual(["Camden Market","Greenwich Market"]);
  });
  test("batch two preserves weekday-specific hours and distinct neighbouring markets", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,6),"East Street Market").time).toBe("08:00–18:30");
    expect(find(date(2,7),"East Street Market").time).toBe("08:00–16:00");
    expect(find(date(2,1),"East Street Market")).toBeUndefined();
    expect(find(date(2,3),"Deptford Market").time).toBe("09:00–17:30");
    expect(find(date(2,4),"Deptford Market")).toBeUndefined();
    expect(find(date(2,4),"Bromley Charter Market").time).toBe("09:00–17:00");
    expect(find(date(2,4),"Enfield Market").time).toBe("09:00–16:00");
    expect(find(date(2,2),"Bromley Charter Market")).toBeUndefined();
    expect(find(date(2,7),"Food & Farmers Market at Beckenham Place Park").time).toBe("10:00–15:00");
    expect(find(date(2,6),"Brockley Market").time).toBe("10:00–14:00");
    expect(find(date(2,6),"Church Street Market").time).toBe("08:00–18:00");
    expect(find(date(2,6),"Alfies Antique Market")).toBeDefined();
    expect(find(date(2,2),"Camden Market").time).toBe("10:00–19:00");
  });
  test("operator batch resolves distinct markets and correct hours", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,6),"Ealing Farmers' Market")).toMatchObject({time:"09:00–13:00",location:"Leeland Road, W13 9HH"});
    expect(find(date(2,6),"Fulham Farmers' Market").time).toBe("09:30–15:00");
    expect(find(date(2,7),"Fulham Farmers' Market")).toBeUndefined();
    expect(find(date(2,7),"Islington Farmers' Market").time).toBe("10:00–14:00");
    expect(find(date(2,7),"Chapel Market")).toBeDefined();
    expect(find(date(2,3),"Bloomsbury Lunch Farmers' Market").time).toBe("09:00–14:00");
    expect(find(date(2,4),"Bloomsbury Lunch Farmers' Market")).toBeDefined();
    expect(find(date(2,5),"Bloomsbury Lunch Farmers' Market")).toBeUndefined();
    expect(find(date(2,4),"Westminster Bridge Lunch Farmers' Market").time).toBe("10:00–15:00");
  });
  test("council and community market batch: distinct programmes and bank holidays", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,2),"Queen's Market").time).toBe("09:00–18:00");
    expect(find(date(2,2),"Queens Square Market")).toBeDefined();
    expect(find(date(2,7),"Queen's Market")).toBeUndefined();
    expect(find(date(2,7),"Queen's Sunday Market").time).toBe("10:00–16:00");
    expect(find(date(2,7),"Queens Square Market").time).toBe("10:00–16:00");
    expect(find(date(2,1),"Jubilee Market").time).toBe("05:00–17:00");
    expect(find(date(2,2),"Jubilee Market").time).toBe("10:30–19:00");
    expect(find(date(2,6),"Jubilee Market").time).toBe("10:00–18:00");
    expect(find(date(3,26),"Grays Antique Market")).toBeUndefined();
    expect(find(date(12,27),"Grays Antique Market")).toBeUndefined();
    expect(find(date(2,1),"Grays Antique Market").time).toBe("10:00–18:00");
    expect(find(date(2,6),"Grays Antique Market")).toBeUndefined();
    expect(find(date(2,7),"Lewisham Market").time).toBe("10:00–16:00");
    expect(find(date(2,6),"Stepney City Farm Farmers' Market").time).toBe("10:00–15:00");
    expect(find(date(2,7),"Stepney City Farm Farmers' Market")).toBeUndefined();
  });
  test("four boroughs: approximate hours, holiday exceptions and distinct markets", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,1),"Goodge Place Market").time).toBe("10:00–15:00 (approximate)");
    expect(find(date(2,4),"Queen's Crescent Market")).not.toHaveProperty("time");
    expect(find(date(2,3),"Swiss Cottage Market").time).toBe("10:00–17:00 (approximate)");
    expect(find(date(2,3),"Swiss Cottage Farmers' Market").time).toBe("10:00–15:00");
    expect(find(date(3,26),"Ridley Road Market").time).toBe("09:30–16:00");
    expect(find(date(3,29),"Ridley Road Market")).toBeUndefined();
    expect(find(date(2,7),"Ridley Road Market")).toBeUndefined();
    expect(find(date(2,7),"Ridley Road Sunday Collective").time).toBe("10:00–16:00");
    expect(find(date(2,7),"Stratford Outdoor Market")).not.toHaveProperty("time");
    expect(find(date(2,7),"Stratford Indoor Market").time).toBe("10:00–16:00");
    expect(find(date(2,7),"The Grove Market")).toBeUndefined();
    expect(find(date(2,6),"Walthamstow Market").time).toBe("08:00–17:30");
    expect(find(date(2,7),"Walthamstow Sunday Social Market").time).toBe("10:00–16:00");
    expect(find(date(2,7),"Walthamstow Market")).toBeUndefined();
  });
  test("weekly batch: Sunday hours, bank holidays and uncertain postcodes", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,6),"Hounslow West Market and Car Boot")).toMatchObject({time:"06:00–15:00",location:"Hounslow West Underground Station car park, Bath Road, Hounslow"});
    expect(find(date(2,7),"Western International Sunday Market").time).toBe("08:30–15:00");
    expect(find(date(2,6),"Venn Street Market").time).toBe("10:00–15:00");
    expect(find(date(2,7),"Venn Street Market")).toBeUndefined();
    expect(find(date(2,7),"Surrey Street Market").time).toBe("10:30–17:00");
    expect(find(date(2,6),"Surrey Street Market").time).toBe("06:00–18:00");
    expect(find(date(2,1),"Whitecross Street Market").time).toBe("11:00–14:00");
    expect(find(date(2,5),"Whitecross Street Market").time).toBe("09:00–18:00");
    expect(find(date(3,26),"Shepherd's Bush Market")).toBeUndefined();
    expect(find(date(2,6),"Shepherd's Bush Market").time).toBe("09:00–18:00");
    expect(find(date(2,7),"Rye Lane Market (indoor)").time).toBe("11:00–17:00");
    expect(find(date(2,1),"Wood Street Indoor Market")).toBeUndefined();
    expect(find(date(2,6),"Stoke Newington Farmers' Market").time).toBe("10:00–14:30");
    expect(find(date(2,7),"Stoke Newington Farmers' Market")).toBeUndefined();
  });
  test("independent markets: distinct locations, variable hours and public admission", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,6),"Princess May School Car Boot").time).toBe("07:30–14:00");
    expect(find(date(2,7),"Princess May School Car Boot")).toBeDefined();
    expect(find(date(2,7),"St Augustine's School Car Boot")).toBeUndefined();
    expect(find(date(2,3),"Crystal Palace Car Boot Sale").time).toBe("07:30–12:00");
    expect(find(date(2,6),"Hampstead Saturday Indoor Market").time).toBe("10:00–17:00");
    expect(find(date(2,6),"Hampstead Community Market")).not.toHaveProperty("time");
    expect(find(date(2,1),"Netil Market").time).toBe("09:00–18:00");
    expect(find(date(2,3),"Netil Market").time).toBe("09:00–22:00");
    expect(find(date(2,6),"Rupert Street Market").time).toBe("15:00–22:00");
    expect(find(date(2,5),"Portobello Green Market").time).toBe("09:00–17:00");
    expect(find(date(2,3),"Romford Market").time).toBe("09:00–16:30");
    expect(find(date(2,6),"Romford Market").time).toBe("09:00–17:00");
    expect(find(date(2,7),"Alexandra Palace Farmers' Market").location).toContain("check venue");
    expect(find(date(2,6),"Capital Antique Market")).toBeUndefined();
  });
  test("monthly ordinals, month exclusions and explicit edition precedence", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    for(const name of ["Eltham Producers' Market","Royal Arsenal Producers Market"]) {
      expect(find(date(2,13),name).time).toBe("10:00–15:00");
      expect(find(date(2,27),name)).toBeDefined();
      expect(find(date(2,6),name)).toBeUndefined();
      expect(find(date(12,11),name)).toBeUndefined();
    }
    expect(find(date(2,28),"Kidbrooke Village Sunday Market")).toBeDefined();
    expect(find(date(12,26),"Kidbrooke Village Sunday Market")).toBeUndefined();
    expect(find(date(1,2),"Ham Parade Market")).toBeUndefined();
    expect(find(date(2,6),"Ham Parade Market").time).toBe("10:00–14:00");
    expect(find(date(1,3),"Kew Village Market")).toBeUndefined();
    expect(find(date(2,7),"Kew Village Market").time).toBe("10:00–14:00");
    expect(find(date(1,16),"Surbiton Farmers' Market")).toBeUndefined();
    const surbiton = getEventsForDate(date(1,16),calendarData).filter(e=>e.name==="Surbiton Farmers' Market");
    expect(surbiton).toHaveLength(1);
    expect(surbiton[0]).not.toHaveProperty("scheduleStatus");
    expect(surbiton[0].link).toBe("https://surbitonpartnership.co.uk/event/surbiton-farmers-market-3/");
    expect(find(date(2,20),"Surbiton Farmers' Market")).toBeDefined();
  });
  test("fortnightly anchor uses calendar dates across DST and never backfills", () => {
    const fortnightly={...rule,fortnightlyAnchor:"2027-03-20"};
    for(const d of [date(3,20),date(4,3),date(4,17),date(10,30),date(11,13)]) expect(getNormalScheduleEvents(d,data([fortnightly]))).toHaveLength(1);
    for(const d of [date(3,6),date(3,27),date(4,10),date(11,6)]) expect(getNormalScheduleEvents(d,data([fortnightly]))).toEqual([]);
    expect(getNormalScheduleEvents(date(4,3),data([{...fortnightly,exclude:{dates:["2027-04-03"]}}]))).toEqual([]);
  });
  test.each([
    {ordinals:null},{ordinals:[]},{ordinals:[0]},{ordinals:[6]},{ordinals:[1.5]},{ordinals:[1,1]},{ordinals:[1,3],ordinal:1},
    {fortnightlyAnchor:null},{fortnightlyAnchor:"2027-02-30"},{fortnightlyAnchor:"2026-12-26"},
    {fortnightlyAnchor:"2027-03-20",ordinal:1},{fortnightlyAnchor:"2027-03-20",ordinals:[1]},
    {fortnightlyAnchor:"2027-03-21"},{fortnightlyAnchor:"2027-03-20",days:{0:null,6:null}}
  ])("rejects invalid extended recurrence %#", fields => {
    expect(()=>getNormalScheduleEvents(date(2,6),data([{...rule,...fields}]))).toThrow();
  });
  test("venue batch retains separate Covent Garden markets, approximate hours and bounded flea series", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,1),"Apple Market (Covent Garden)").time).toBe("10:00–18:00");
    expect(find(date(2,1),"East Colonnade Market (Covent Garden)").time).toBe("10:30–19:00");
    expect(find(date(2,6),"Richmond Duck Pond Market").time).toBe("Hours vary seasonally; check organiser");
    expect(find(date(2,5),"Richmond Duck Pond Market")).toBeUndefined();
    expect(find(date(2,6),"Islington Square Saturday Market").time).toBe("11:00–17:00");
    expect(find(date(2,2),"Trash & Treasure Street Food Lunchtimes").time).toBe("11:30–14:30");
    expect(find(date(2,5),"Trash & Treasure Street Food Lunchtimes")).toBeUndefined();
    expect(find(date(3,28),"Flea London at Hackney Bridge").time).toBe("11:00–17:00");
    expect(find(date(4,3),"Flea London at Hackney Bridge")).toBeUndefined();
  });
  test("specialist schedules, published closures and unresolved summer Fridays", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    for(const d of [date(1,4),date(1,11),date(1,18),date(1,25),date(2,1),date(2,8)]) expect(find(d,"Greenwich Market")).toBeUndefined();
    expect(find(date(2,15),"Greenwich Market").time).toBe("10:00–17:30");
    expect(find(date(2,7),"Greenwich Market").time).toBe("10:00–17:30");
    expect(find(date(2,4),"Old Spitalfields Daily Market")).toBeUndefined();
    expect(find(date(2,4),"Old Spitalfields Antiques Market").time).toBe("08:00–17:00");
    expect(find(date(2,6),"Old Spitalfields Daily Market").time).toBe("10:00–18:00");
    expect(find(date(2,5),"Old Spitalfields Vinyl Market").time).toBe("10:00–17:00");
    expect(find(date(2,19),"Old Spitalfields Vinyl Market")).toBeDefined();
    expect(find(date(2,12),"Old Spitalfields Vinyl Market")).toBeUndefined();
    expect(find(date(2,5),"Old Spitalfields Daily Market")).toBeDefined();
    expect(find(date(2,1),"Petticoat Lane Street Food").time).toBe("08:00–16:00");
    expect(find(date(2,7),"Petticoat Lane Street Food")).toBeUndefined();
    expect(find(date(2,6),"North End Road Outdoor Market").time).toBe("08:00–18:00");
    expect(find(date(2,3),"Rathbone Market")).toBeUndefined();
    expect(find(date(2,4),"Rathbone Market").time).toBe("09:00–17:00");
    expect(find(date(2,6),"Maltby Street Market").time).toBe("10:30–17:00 (approximate)");
    expect(find(date(2,7),"Maltby Street Market").time).toBe("11:00–16:00");
    expect(find(date(7,2),"Maltby Street Market")).toBeUndefined();
    expect(find(date(2,6),"Seven Sisters Market").time).toBe("09:00–20:00");
    expect(find(date(2,7),"Seven Sisters Market").time).toBe("10:00–16:00");
  });
  test("community markets: monthly patterns, incomplete seasonal dates and unknown hours", () => {
    const find = (d,name) => getNormalScheduleEvents(d,calendarData).find(e=>e.name===name);
    expect(find(date(2,21),"Calthorpe's Flea Market").time).toBe("10:00–14:00");
    expect(find(date(2,14),"Calthorpe's Flea Market")).toBeUndefined();
    expect(find(date(2,13),"North Chingford Village Market").time).toBe("09:00–17:00");
    expect(find(date(2,6),"North Chingford Village Market")).toBeUndefined();
    expect(find(date(2,6),"West Green Market")).not.toHaveProperty("time");
    expect(find(date(2,13),"West Green Market")).toBeUndefined();
    expect(find(date(2,6),"Walthamstow Saturday Social Food Market").time).toBe("11:00–17:00");
    expect(find(date(2,21),"South Woodford Market").time).toBe("10:00–16:00 (approximate)");
    expect(find(date(9,5),"Wanstead Market")).toBeUndefined();
    expect(find(date(10,3),"Wanstead Market").time).toBe("10:00–16:00");
    expect(find(date(1,3),"Ruislip Duck Pond Market")).toBeUndefined();
    expect(find(date(1,17),"Ruislip Duck Pond Market")).toMatchObject({time:"10:00–15:00",scheduleStatus:"normal"});
    expect(find(date(2,7),"Ruislip Duck Pond Market").time).toBe("10:00–15:00");
    expect(find(date(2,21),"Ruislip Duck Pond Market")).toBeDefined();
    expect(find(date(2,14),"Ruislip Duck Pond Market")).toBeUndefined();
    expect(find(date(2,3),"Urban Makers at Old Spitalfields Market").time).toBe("11:00–17:00");
    expect(find(date(2,27),"Urban Makers at Old Spitalfields Market")).toBeUndefined();
    expect(find(date(2,21),"Balham Car Boot")).toBeUndefined();
    expect(find(date(2,21),"Peckham Car Boot")).toBeUndefined();
  });
  test("absence, other year, explicit date precedence, null hours, bounds, ordinal and exclusions", () => {
    expect(getNormalScheduleEvents(date(2,6),data(undefined))).toEqual([]);
    expect(getNormalScheduleEvents(new Date(2026,1,7),data([rule]))).toEqual([]);
    const explicit={eventId:rule.eventId,date:"2027-02-06",overrides:{time:"09:00–13:00"}};
    const result=getEventsForDate(date(2,6),data([rule],[explicit]));
    expect(result).toHaveLength(1);
    expect(result[0].time).toBe("09:00–13:00");
    expect(result[0]).not.toHaveProperty("scheduleStatus");
    expect(getNormalScheduleEvents(date(2,6),data([{...rule,days:{6:null}}]))[0]).not.toHaveProperty("time");
    const scoped={...rule,from:"2027-02-01",until:"2027-04-30",ordinal:2,exclude:{months:[3],dates:["2027-04-10"]}};
    expect(getNormalScheduleEvents(date(2,13),data([scoped]))).toHaveLength(1);
    for(const d of [date(1,9),date(2,6),date(3,13),date(4,10),date(5,8)]) expect(getNormalScheduleEvents(d,data([scoped]))).toEqual([]);
  });
  test.each([null,{},[null],[{...rule,eventId:"missing"}],[rule,rule],[{...rule,days:{}}],[{...rule,days:[]}],[{...rule,days:{7:null}}],[{...rule,days:{6:{opens:"25:00",closes:"26:00"}}}],[{...rule,days:{6:{opens:"14:00",closes:"08:30"}}}],[{...rule,days:{6:{opens:"08:30",closes:"14:00",approximate:"yes"}}}],[{...rule,days:{6:{opens:8,closes:"14:00"}}}],[{...rule,days:{6:false}}],[{...rule,days:null}],[{...rule,from:"2027-02-30"}],[{...rule,until:"2028-01-01"}],[{...rule,from:"2027-04-01",until:"2027-02-01"}],[{...rule,ordinal:0}],[{...rule,ordinal:1.5}],[{...rule,ordinal:6}],[{...rule,exclude:{dates:["2027-02-30"]}}]].map(value=>[value]))("rejects malformed rules %#", value=> {
    expect(()=>getNormalScheduleEvents(date(2,6),data(value))).toThrow();
  });
  test("date-specific normal hours preserve status, scope and precedence", () => {
    const scoped = {...rule, hoursByDate: {"2027-02-06": {opens:"10:00",closes:"16:00"}, "2027-02-13": null, "2027-02-07": {opens:"10:00",closes:"16:00"}}};
    expect(getNormalScheduleEvents(date(2,6),data([scoped]))[0]).toMatchObject({time:"10:00–16:00",scheduleStatus:"normal"});
    expect(getNormalScheduleEvents(date(2,13),data([scoped]))[0]).not.toHaveProperty("time");
    expect(getNormalScheduleEvents(date(2,7),data([scoped]))).toEqual([]);
    expect(getNormalScheduleEvents(date(2,6),data([{...scoped,exclude:{dates:["2027-02-06"]}}]))).toEqual([]);
    const explicit={eventId:rule.eventId,date:"2027-02-06",overrides:{time:"09:00–13:00"}};
    expect(getEventsForDate(date(2,6),data([scoped],[explicit]))[0].time).toBe("09:00–13:00");
  });
  test.each([null, [], 1, {"2027-02-30":null}, {"2028-01-01":null}, {"2027-02-06":{opens:"10:00",closes:"09:00"}}])("rejects invalid date-hour override %#", hoursByDate => {
    expect(()=>getNormalScheduleEvents(date(2,6),data([{...rule,hoursByDate}]))).toThrow();
  });
  test.each(["2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30"])("Seven Sisters projected holiday %s", key => {
    const events=getEventsForDate(new Date(key+"T12:00:00"),calendarData).filter(e=>e.name==="Seven Sisters Market");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({time:"10:00–16:00",scheduleStatus:"normal"});
  });
  test("24:00 is a same-day closing boundary only, not a new occurrence", () => {
    const midnight = {...rule, days:{6:{opens:"08:00",closes:"24:00"}}};
    expect(getNormalScheduleEvents(date(2,6),data([midnight]))[0]).toMatchObject({time:"08:00–24:00",scheduleStatus:"normal"});
    expect(getNormalScheduleEvents(date(2,7),data([midnight]))).toEqual([]);
    const override = {...rule,hoursByDate:{"2027-02-06":{opens:"10:00",closes:"24:00"}}};
    expect(getNormalScheduleEvents(date(2,6),data([override]))[0].time).toBe("10:00–24:00");
  });
  test.each([{opens:"24:00",closes:"24:00"},{opens:"08:00",closes:"24:01"},{opens:"08:00",closes:"00:00"},{opens:"24:00",closes:"23:00"}])("rejects invalid midnight boundaries %#", hours => {
    expect(()=>getNormalScheduleEvents(date(2,6),data([{...rule,days:{6:hours}}]))).toThrow();
    expect(()=>getNormalScheduleEvents(date(2,6),data([{...rule,hoursByDate:{"2027-02-06":hours}}]))).toThrow();
  });
  test("rejects overlap with legacy rule IDs", () => {
    expect(()=>getNormalScheduleEvents(date(2,6),{...data([rule]),weeklyEvents:[{eventId:rule.eventId}]})).toThrow();
  });
  test("lazy regular-market group is labelled, expands once, preserves link and status", () => {
    document.body.innerHTML='<div id="calendar"></div>';
    buildCalendar(data([rule]),new Date(2026,0,1));
    const details=document.querySelector(".normal-schedules");
    expect(details.querySelector("summary").textContent).toContain("check before travel");
    expect(details.querySelector(".event")).toBeNull();
    details.dispatchEvent(new Event("toggle"));
    expect(details.querySelector(".event")).toBeNull();
    details.open=true;
    details.dispatchEvent(new Event("toggle"));
    expect(details.querySelector(".normal-schedule-note").textContent).toContain("not a confirmed opening");
    expect(details.querySelectorAll(".event")).toHaveLength(1);
    expect(details.querySelector(".event").dataset.scheduleStatus).toBe("normal");
    expect(details.querySelector("a").href).toBe("https://barnesfarmersmarket.co.uk/about-us/");
    details.dispatchEvent(new Event("toggle"));
    expect(details.querySelectorAll(".event")).toHaveLength(1);
  });
});

// #48: operator policy supports the usual holiday pattern, not individual confirmation.
test.each(["2027-01-01","2027-12-26"])("Camden and Greenwich retain normal-schedule status on %s", key => {
  const events=getEventsForDate(new Date(key+"T12:00:00"),calendarData);
  for(const name of ["Camden Market","Greenwich Market"]) expect(events.find(e=>e.name===name)).toMatchObject({scheduleStatus:"normal"});
});
test("Camden and Greenwich Christmas closures and Greenwich winter Monday stall closures are retained",()=>{
  const on=key=>getEventsForDate(new Date(key+"T12:00:00"),calendarData);
  for(const name of ["Camden Market","Greenwich Market"]) expect(on("2027-12-25").find(e=>e.name===name)).toBeUndefined();
  for(const key of ["2027-01-04","2027-01-11","2027-01-18","2027-01-25","2027-02-01","2027-02-08"]) expect(on(key).find(e=>e.name==="Greenwich Market")).toBeUndefined();
  expect(on("2027-02-15").find(e=>e.name==="Greenwich Market")).toMatchObject({scheduleStatus:"normal"});
});

test("Stoke Newington Farmers Market honours the announced January break",()=>{
 const find=key=>getEventsForDate(new Date(key+"T12:00:00"),calendarData).find(e=>e.name==="Stoke Newington Farmers' Market");
 expect(find("2027-01-02")).toBeUndefined();
 expect(find("2027-01-09")).toMatchObject({time:"10:00–14:30",scheduleStatus:"normal"});
 expect(find("2027-12-25")).toBeUndefined();
});

test("market scope and seasonal hours are visible without changing recurrence",()=>{
 for(const d of [new Date(2027,1,6,12),new Date(2027,1,7,12),new Date(2027,7,7,12)]){
  const events=getNormalScheduleEvents(d,calendarData);
  expect(events.find(e=>e.name==="Lloyd Park Market (Sunday: hot food stalls only)")?.time).toBe("10:00–16:00");
  expect(events.find(e=>e.name==="Richmond Duck Pond Market")?.time).toBe("Hours vary seasonally; check organiser");
 }
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="richmondDuckPondMarket");
 const invalid={...calendarData,normalSchedules:[{...rule,days:{"6":{variable:true,opens:"10:30",closes:"16:00"}}}]};
 expect(()=>getNormalScheduleEvents(new Date(2027,1,6,12),invalid)).toThrow("Invalid normal schedule hours");
});

test("South Harrow market visitor information avoids disputed entrance postcode",()=>{
 const e=getNormalScheduleEvents(new Date(2027,1,6,12),calendarData).find(x=>x.name==="South Harrow Indoor Market");
 expect(e).toMatchObject({location:"Northolt Road, South Harrow, London (check entrance postcode)",link:"https://www.visitlondon.com/things-to-do/place/607585-south-harrow-market",scheduleStatus:"normal"});
});

test("Chalton publishes the ordinary Wed–Fri schedule with trial qualification",()=>{
 const find=d=>getNormalScheduleEvents(d,calendarData).find(e=>e.name.startsWith("Chalton Street Market"));
 expect(find(new Date(2027,1,3,12))?.name).toBe("Chalton Street Market (Mon/Tue trial — check council)");
 expect(find(new Date(2027,1,1,12))).toBeUndefined();
 expect(find(new Date(2027,1,2,12))).toBeUndefined();
});

test("Camden New Year's Day festive hours override only 1 January 2027",()=>{
  const on=key=>getEventsForDate(new Date(key+"T12:00:00"),calendarData).find(e=>e.name==="Camden Market");
  expect(on("2027-01-01")).toMatchObject({time:"12:00–18:00",scheduleStatus:"normal"});
  for(const key of ["2027-01-02","2027-12-26","2027-12-31"]) expect(on(key)).toMatchObject({time:"10:00–19:00",scheduleStatus:"normal"});
  expect(on("2027-12-25")).toBeUndefined();
});
