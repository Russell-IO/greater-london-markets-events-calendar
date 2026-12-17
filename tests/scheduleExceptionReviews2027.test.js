import {readFileSync} from "node:fs";
import {calendarData} from "../js/data/2027/calendar.js";
import {calendarData as calendar2026} from "../js/data/2026/calendar.js";
import {getEventsForDate,getNormalScheduleEvents,getScheduleExceptionReviews} from "../js/core/eventEngine.js";
import {buildCalendar} from "../js/core/calendar.js";
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";

test("the generated browser index matches all current unresolved normal exclusion claims",()=>{
 const report=auditPublishedClaims(publishedClaimInventory(),readPublishedChecks(process.cwd()));
 const expected=[...new Set(report.outstanding.filter(r=>r.scope==="normal"&&r.field==="exclusions").map(r=>r.productionId))].sort();
 expect(calendarData.holidayReviewEventIds).toEqual(expected);
 expect(readFileSync("data/2027/holiday-review.json","utf8")).toBe(JSON.stringify(expected,null,2)+"\n");
});
const date=key=>new Date(key+"T12:00:00");
test("review-only entries never add a scheduled occurrence or expose projected hours",()=>{
 const name="Ealing Farmers' Market";
 const christmas=date("2027-12-25");
 const reviews=getScheduleExceptionReviews(christmas,calendarData);
 expect(reviews.find(r=>r.name===name)).toEqual({name,link:"https://www.lfm.org.uk/markets/ealing/"});
 expect(getEventsForDate(christmas,calendarData).some(r=>r.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(date("2027-01-01"),calendarData).some(r=>r.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(date("2027-01-02"),calendarData).some(r=>r.name==="Stoke Newington Farmers' Market")).toBe(false);
 expect(getScheduleExceptionReviews(date("2026-12-25"),calendar2026)).toEqual([]);
 expect(getScheduleExceptionReviews(date("2026-12-25"),calendarData)).toEqual([]);
});
test("explicit occurrences take precedence over a review-only exception",()=>{
 const data={...calendarData,individualEvents:[...calendarData.individualEvents,{eventId:"lfmEaling",date:"2027-12-25"}]};
 expect(getEventsForDate(date("2027-12-25"),data).some(r=>r.name==="Ealing Farmers' Market")).toBe(true);
 expect(getScheduleExceptionReviews(date("2027-12-25"),data).some(r=>r.name==="Ealing Farmers' Market")).toBe(false);
});
test("visitor display separates reviewed exceptions from real events even on otherwise empty days",()=>{
 document.body.innerHTML='<div id="calendar"></div>';
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="lfmEaling");
 const data={...calendarData,normalSchedules:[rule],individualEvents:[],holidayReviewEventIds:["lfmEaling"]};
 buildCalendar(data,date("2026-01-01"));
 const groups=[...document.querySelectorAll(".schedule-exception-reviews")];
 expect(groups).toHaveLength(1);
 const group=groups[0];
 expect(group.querySelector("summary").textContent).toContain("not event listings");
 expect(group.textContent).toContain("Do not assume these markets are open");
 expect(group.textContent).toContain("Ealing Farmers' Market");
 expect(group.querySelector(".event, .normal-schedules")).toBeNull();
 expect(group.closest(".day").querySelector(".event, .normal-schedules")).toBeNull();
 expect(group.querySelector("a").href).toBe("https://www.lfm.org.uk/markets/ealing/");
});

test("Queen's Crescent Christmas closure follows council standing policy, not the exception review list",()=>{
 const name="Queen's Crescent Market";
 expect(getEventsForDate(new Date("2027-12-25T12:00:00"),calendarData).some(e=>e.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(new Date("2027-12-25T12:00:00"),calendarData).some(e=>e.name===name)).toBe(false);
 expect(getEventsForDate(new Date("2027-12-18T12:00:00"),calendarData).some(e=>e.name===name)).toBe(true);
});

test.each(["Blackheath","Highbury Fields"])("%s Sunday closure follows operator standing policy",market=>{
 const name=market+" Farmers' Market";
 expect(getEventsForDate(date("2027-12-26"),calendarData).some(e=>e.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(date("2027-12-26"),calendarData).some(e=>e.name===name)).toBe(false);
 expect(getEventsForDate(date("2027-12-19"),calendarData).some(e=>e.name===name)).toBe(true);
});

test.each(["lfmHighStreetKensington","lfmIslington","lfmMarylebone","lfmQueensPark","lfmWalthamstow"])("%s uses the operator's standing Sunday festive exception",id=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(Object.keys(rule.days)).toEqual(["0"]);
 expect(rule.exclude.dates).toEqual(["2027-12-26"]);
 expect(calendarData.holidayReviewEventIds).not.toContain(id);
});

test.each([["eastStreetMarket",["2027-01-01","2027-12-25","2027-12-26"]],["northCrossRoadMarket",["2027-12-25"]],["bermondseyAntiqueMarket",["2027-01-01"]],["blueMarket",["2027-01-01","2027-12-25"]]])("%s standing holiday exceptions are distinct from unresolved reviews",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).not.toContain(id);
});

test("Portobello full street market follows its standing holiday policy",()=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="portobelloRoadMarket");
 expect(rule.exclude.dates).toEqual(["2027-01-01","2027-12-25"]);
 expect(calendarData.holidayReviewEventIds).not.toContain(rule.eventId);
});

test.each([["shepherdsBushMarket",["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"],["2027-12-26"]],["enfieldMarket",["2027-01-01","2027-12-25"],["2027-12-26"]],["romfordMarket",["2027-01-01","2027-12-25"],["2027-12-26"]],["barkingMarket",["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"],["2027-12-26"]],["woodStreetIndoorMarket",["2027-01-01","2027-12-25"],["2027-12-26"]],["maltbyStreetMarket",["2027-12-25","2027-12-26"],["2027-01-01"]]])("%s retains operative unresolved festive dates only",(id,dates,removed)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
 for(const date of removed)expect(rule.exclude.dates).not.toContain(date);
});

test.each([["berwickStreetMarket",["2027-01-01","2027-12-25"]],["churchStreetMarket",["2027-01-01","2027-12-25"]],["rupertStreetMarket",["2027-01-01","2027-12-25"]],["struttonGroundMarket",["2027-01-01"]],["tachbrookStreetMarket",["2027-01-01","2027-12-25"]]])("%s removes redundant festive dates without promoting the remaining review",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
});

test.each([["lfmBalham",["2027-12-25"]],["lfmEaling",["2027-12-25"]],["lfmNottingHill",["2027-12-25"]],["lfmParliamentHill",["2027-12-25"]],["lfmPimlicoRoad",["2027-12-25"]],["lfmSouthKensington",["2027-12-25"]],["lfmTwickenham",["2027-12-25"]],["lfmWestHampstead",["2027-12-25"]],["lfmWimbledon",["2027-12-25"]],["alexandraPalaceFarmersMarket",["2027-12-26"]],["beckenhamPlaceFarmers",["2027-12-26"]],["brockleyMarket",["2027-12-25"]],["crystalPalaceFoodMarket",["2027-12-25"]],["herneHillMarket",["2027-12-26"]],["hornimanMarket",["2027-12-26"]],["ovalFarmersMarket",["2027-12-25"]],["stepneyCityFarmFarmersMarket",["2027-12-25"]],["telegraphHillMarket",["2027-12-25"]],["northEndRoadMarket",["2027-01-01","2027-12-25"]]])("%s retains only operative unresolved festive dates",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
});

test("Chiswick Food Market standing Easter and Christmas Sunday exclusions are supported",()=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="foodMarket");
 expect(rule.exclude.dates).toEqual(["2027-03-28","2027-12-26"]);
 expect(calendarData.holidayReviewEventIds).not.toContain("foodMarket");
});
test.each([["ridleyRoadSundayCollective",["2027-12-26"]],["bethnalGreenMarket",["2027-01-01","2027-12-25"]],["brickLaneStreetMarket",["2027-12-26"]],["chrispStreetMarket",["2027-01-01","2027-12-25"]],["columbiaRoadFlowerMarket",["2027-12-26"]],["petticoatLaneMarket",["2027-12-26"]],["petticoatLaneStreetFood",["2027-01-01"]],["romanRoadMarket",["2027-12-25"]],["romanRoadSquareMarket",["2027-01-01","2027-12-25"]],["watneyMarket",["2027-01-01","2027-12-25"]],["whitechapelMarket",["2027-01-01","2027-12-25"]],["earlhamStreetMarket",["2027-01-01","2027-12-25"]],["goodgePlaceMarket",["2027-01-01"]],["leatherLaneMarket",["2027-01-01"]],["plenderStreetMarket",["2027-01-01","2027-12-25"]],["swissCottageMarket",["2027-01-01","2027-12-25"]],["walthamstowMarket",["2027-01-01","2027-12-25"]],["walthamstowSaturdaySocial",["2027-12-25"]],["walthamstowSundaySocialMarket",["2027-12-26"]],["alfiesAntiques",["2027-01-01","2027-12-25"]],["kellandRoadMarket",["2027-01-01","2027-12-25"]],["woodgrangeMarket",["2027-12-25"]],["theGroveMarket",["2027-01-01","2027-12-25"]]])("%s retains operative unresolved holiday dates",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
});

// Month exclusions are supported standing policy; redundant dates do not imply exact-date closures.
test.each([["hamParadeMarket",1],["kewVillageMarket",1],["royalArsenalProducersMarket",12],["kidbrookeVillageMarket",12]])("%s has a supported month-only exception and no unresolved holiday marker",(id,month)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude).toEqual({months:[month]});
 expect(calendarData.holidayReviewEventIds).not.toContain(id);
});

test.each([["bromleyCharterMarket",["2027-01-01","2027-12-25"]],["hounslowWestMarketCarBoot",["2027-12-25","2027-12-26"]],["newAddingtonMarket",["2027-01-01"]],["southHarrowIndoorMarket",["2027-01-01","2027-12-25"]],["hampsteadSaturdayIndoorMarket",["2027-12-25"]],["islingtonSquareSaturdayMarket",["2027-12-25"]],["rathboneMarket",["2027-01-01","2027-12-25"]],["elephantPassageLatinAmericanMarket",["2027-12-25"]],["fulhamFarmersMarket",["2027-12-25"]],["camberwellGreenMarket",["2027-12-25"]],["catfordMarket",["2027-01-01","2027-12-25"]],["deptfordMarket",["2027-01-01","2027-12-25"]],["westernInternationalSundayMarket",["2027-12-26"]]])("%s retains only operative unresolved holiday dates after outer/local scope review",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
});

test.each([["hoxtonStreetMarket",["2027-12-25"],true],["ridleyRoadMarket",["2027-01-01","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"],true],["archwayMarket",["2027-12-25"],false],["camdenPassageMarket",["2027-12-25"],false],["exmouthMarket",["2027-01-01"],false],["stroudGreenMarket",["2027-12-26"],true],["tufnellParkMarket",["2027-12-25"],true],["whitecrossStreetMarket",["2027-01-01"],false],["chatsworthRoadMarket",["2027-12-26"],false],["princessMayCarBoot",["2027-12-25","2027-12-26"],false],["stAugustinesCarBoot",["2027-12-25"],false],["lowerMarshMarket",["2027-01-01"],false]])("%s keeps operative holiday dates and the correct review status",(id,dates,supported)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds.includes(id)).toBe(!supported);
});

test.each([["lloydParkMarket",["2027-12-25","2027-12-26"]],["richmondDuckPondMarket",["2027-12-25","2027-12-26"]],["vennStreetMarket",["2027-12-25"]],["victoriaParkMarket",["2027-12-26"]],["broadwayMarket",["2027-12-25","2027-12-26"]],["primroseHillFoodMarket",["2027-12-25"]],["barnesFarmers",["2027-12-25"]],["brookGreenFarmers",["2027-12-25"]],["queensMarket",["2027-01-01","2027-12-25"]],["queensSundayMarket",["2027-12-26"]]])("%s retains only operative unresolved holiday dates",(id,dates)=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(dates);
 expect(calendarData.holidayReviewEventIds).toContain(id);
});
test("Ruislip retains only the unresolved first Sunday and restores the third Sunday as a usual-pattern listing",()=>{
 const id="ruislipDuckPondMarket",name="Ruislip Duck Pond Market";
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude).toEqual({dates:["2027-01-03"]});
 expect(calendarData.holidayReviewEventIds).toContain(id);
 expect(getEventsForDate(date("2027-01-03"),calendarData).some(e=>e.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(date("2027-01-03"),calendarData).some(e=>e.name===name)).toBe(true);
 for(const day of ["2027-01-17","2027-02-07","2027-02-21"]){
  const events=getEventsForDate(date(day),calendarData).filter(e=>e.name===name);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({time:"10:00–15:00",scheduleStatus:"normal"});
  expect(getScheduleExceptionReviews(date(day),calendarData).some(e=>e.name===name)).toBe(false);
 }
 const report=auditPublishedClaims(publishedClaimInventory(),readPublishedChecks(process.cwd()));
 const current=report.rows.find(r=>r.productionId===id&&r.field==="exclusions");
 expect(current).toMatchObject({value:{dates:["2027-01-03"]},status:"not-established"});
 expect(report.supersededClaims.find(r=>r.productionId===id&&r.field==="exclusions")).toMatchObject({value:{months:[1]},disposition:"changed-value",verification:{status:"not-established"},successor:{value:{dates:["2027-01-03"]}}});
});

test("Wanstead keeps unresolved September festival hold but removes three non-operative exact dates",()=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="wansteadMarket");
 expect(rule.exclude).toEqual({months:[9]});
 expect(calendarData.holidayReviewEventIds).toContain(rule.eventId);
});

test("announced New Year Vinyl Friday is explicit, unique and has no invented festive hours",()=>{
 const id="oldSpitalfieldsVinylMarket",name="Old Spitalfields Vinyl Market";
 const newYear=date("2027-01-01");
 const matches=getEventsForDate(newYear,calendarData).filter(e=>e.name===name);
 expect(matches).toHaveLength(1);
 expect(matches[0]).not.toHaveProperty("time");
 expect(matches[0].link).toBe("https://oldspitalfieldsmarket.com/events/vinyl-market");
 expect(getNormalScheduleEvents(newYear,calendarData).some(e=>e.name===name)).toBe(false);
 expect(getScheduleExceptionReviews(newYear,calendarData).some(e=>e.name===name)).toBe(false);
 expect(calendarData.holidayReviewEventIds).not.toContain(id);
 expect(calendarData.normalSchedules.find(r=>r.eventId===id).exclude).toBeUndefined();
 expect(getNormalScheduleEvents(date("2027-01-15"),calendarData).find(e=>e.name===name).time).toBe("10:00–17:00");
 expect(getEventsForDate(newYear,calendarData).some(e=>e.name==="Old Spitalfields Daily Market")).toBe(false);
});

test("official Green market New Year closures do not change the separate street market",()=>{
 const id="portobelloGreenMarket",green="Portobello Green Market",street="Portobello Road Market — full street market";
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.exclude.dates).toEqual(["2027-01-01","2027-01-02","2027-01-03","2027-12-25","2027-12-26"]);
 expect(calendarData.holidayReviewEventIds).toContain(id); // December remains unresolved.
 for(const day of ["2027-01-01","2027-01-02","2027-01-03"]){
  expect(getEventsForDate(date(day),calendarData).some(e=>e.name===green)).toBe(false);
 }
 expect(getEventsForDate(date("2027-01-02"),calendarData).some(e=>e.name===street)).toBe(true);
 expect(getEventsForDate(date("2027-01-01"),calendarData).some(e=>e.name===street)).toBe(false);
 expect(getEventsForDate(date("2027-01-03"),calendarData).some(e=>e.name===street)).toBe(false);
 for(const day of ["2027-01-08","2027-01-09","2027-01-10"]){
  expect(getEventsForDate(date(day),calendarData).find(e=>e.name===green).time).toBe("09:00–17:00");
 }
 for(const day of ["2027-12-25","2027-12-26"]){
  expect(getEventsForDate(date(day),calendarData).some(e=>e.name===green)).toBe(false);
  expect(getScheduleExceptionReviews(date(day),calendarData).some(e=>e.name===green)).toBe(true);
 }
});

test("St James's market excludes all eight English bank holidays, not ordinary weekdays",()=>{
 const id="stJamesStreetFoodMarket",name="St James's Piccadilly Street Food Market";
 const holidays=["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-27","2027-12-28"];
 expect(calendarData.normalSchedules.find(r=>r.eventId===id).exclude.dates).toEqual(holidays);
 expect(calendarData.holidayReviewEventIds).not.toContain(id);
 for(const day of holidays){
  expect(getEventsForDate(date(day),calendarData).some(e=>e.name===name)).toBe(false);
  expect(getScheduleExceptionReviews(date(day),calendarData).some(e=>e.name===name)).toBe(false);
 }
 for(const day of ["2027-01-04","2027-03-25","2027-03-30","2027-05-04","2027-06-01","2027-08-31","2027-12-29"]){
  expect(getNormalScheduleEvents(date(day),calendarData).find(e=>e.name===name).time).toBe("11:00–15:00");
 }
});

test("Stroud Green's supported Sunday-after-Christmas exception does not surface an unresolved review",()=>{
 const rule=calendarData.normalSchedules.find(r=>r.eventId==="stroudGreenMarket");
 const normal=getEventsForDate(date("2027-12-19"),calendarData).find(e=>e.name==="Stroud Green Market");
 expect(normal).toBeDefined();
 expect(rule.exclude.dates).toEqual(["2027-12-26"]);
 expect(getEventsForDate(date("2027-12-26"),calendarData).some(e=>e.name===normal.name)).toBe(false);
 expect(getScheduleExceptionReviews(date("2027-12-26"),calendarData).some(e=>e.name===normal.name)).toBe(false);
});

test("Capital Carboot restores year-round ordinary Sundays without confirming festive dates",()=>{
 const id="capitalCarbootSunday",name="Capital Carboot Sale — Sunday";
 const rule=calendarData.normalSchedules.find(r=>r.eventId===id);
 expect(rule.from).toBeUndefined();
 expect(rule.until).toBeUndefined();
 expect(rule.exclude.dates).toEqual(["2027-01-03","2027-03-28","2027-08-29","2027-12-26"]);
 expect(calendarData.holidayReviewEventIds).toContain(id);
 for(const key of ["2027-01-10","2027-01-17","2027-01-24","2027-01-31","2027-12-05","2027-12-12","2027-12-19"]){
  const matches=getEventsForDate(date(key),calendarData).filter(e=>e.name===name);
  expect(matches).toHaveLength(1);
  expect(matches[0]).toMatchObject({time:"10:15–14:30",scheduleStatus:"normal"});
 }
 for(const key of rule.exclude.dates){
  expect(getEventsForDate(date(key),calendarData).some(e=>e.name===name)).toBe(false);
  expect(getScheduleExceptionReviews(date(key),calendarData).some(e=>e.name===name)).toBe(true);
 }
 const report=auditPublishedClaims(publishedClaimInventory(),readPublishedChecks(process.cwd()));
 expect(report.rows.some(r=>r.productionId===id&&r.field==="bounds")).toBe(false);
 expect(report.rows.find(r=>r.productionId===id&&r.field==="exclusions")).toMatchObject({value:rule.exclude,status:"not-established"});
 expect(report.supersededClaims.find(r=>r.productionId===id&&r.field==="bounds")).toMatchObject({disposition:"removed-field",verification:{status:"not-established"}});
 expect(report.supersededClaims.find(r=>r.productionId===id&&r.field==="exclusions")).toMatchObject({disposition:"changed-value",verification:{status:"supported"},successor:{value:rule.exclude}});
});
