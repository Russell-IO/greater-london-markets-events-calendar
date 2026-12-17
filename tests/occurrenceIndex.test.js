/** @jest-environment node */
import {buildOccurrenceIndex,occurrenceKey} from "../js/core/occurrenceIndex.js";
import {getEventsForDate} from "../js/core/eventEngine.js";
import {getCalendarData} from "../js/data/index.js";
import {initialFilterState,reduceFilters,selectOccurrences,readFilterUrl,writeFilterUrl} from "../js/core/filterState.js";
const data=(changes={})=>({year:2027,status:"provisional",individualEvents:[],weeklyEvents:[],monthlyEvents:[],...changes});
const edition=(eventId,date,overrides={},sessionId)=>({eventId,date,overrides,...(sessionId?{sessionId}:{})});

test("stable source identity survives renamed event, changed hours and reordered records",()=>{
 const a=edition("foodMarket","2027-01-02",{name:"First name"});
 const b=edition("duckPond","2027-01-02");
 const first=buildOccurrenceIndex(data({individualEvents:[a,b]}));
 const second=buildOccurrenceIndex(data({individualEvents:[b,{...a,overrides:{name:"New name",time:"11:00–15:00"}}]}));
 const key=occurrenceKey("foodMarket","2027-01-02","explicit");
 expect(first.getById(key).event.name).toBe("First name");
 expect(second.getById(key).event.name).toBe("New name");
 expect(first.occurrences.map(o=>o.id).sort()).toEqual(second.occurrences.map(o=>o.id).sort());
});
test("distinct source sessions stay distinct; ambiguous same-date identity is rejected",()=>{
 const a=edition("foodMarket","2027-01-02",{},"morning"),b=edition("foodMarket","2027-01-02",{},"afternoon");
 expect(buildOccurrenceIndex(data({individualEvents:[a,b]})).occurrences).toHaveLength(2);
 expect(()=>buildOccurrenceIndex(data({individualEvents:[a,a]}))).toThrow("Ambiguous occurrence identity");
});
test("normal precedence, legacy scope and review-only exclusions preserved",()=>{
 const annual=data({individualEvents:[edition("foodMarket","2027-01-02")],monthlyEvents:[{eventId:"duckPond",sunday:1}],normalSchedules:[{eventId:"foodMarket",days:{6:{opens:"09:00",closes:"15:00"}},exclude:{dates:["2027-01-09"]}}],holidayReviewEventIds:["foodMarket"]});
 const index=buildOccurrenceIndex(annual);
 expect(index.getByDate("2027-01-02").map(o=>o.kind)).toEqual(["explicit"]);
 expect(index.getByDate("2027-01-03").map(o=>o.kind)).toEqual(["legacy-monthly"]);
 expect(index.getByDate("2027-01-09")).toEqual([]);
 expect(index.getReviews("2027-01-09")).toHaveLength(1);
 expect(index.getByDate("2027-01-16")[0].kind).toBe("normal");
 expect(index.getByDate("2027-01-16")[0].event.scheduleStatus).toBe("normal");
});
test("opt-in identified output preserves exact existing event shape",()=>{
 const annual=data({individualEvents:[edition("foodMarket","2027-01-02")]});
 const date=new Date(2027,0,2,12);
 expect(getEventsForDate(date,annual,true).map(x=>x.event)).toEqual(getEventsForDate(date,annual));
});
test("immutable index protects nested admission and original annual source",()=>{
 const admission={status:"unknown"};
 const annual=data({individualEvents:[edition("foodMarket","2027-01-02",{admission})]});
 const index=buildOccurrenceIndex(annual);
 expect(Object.isFrozen(index.occurrences)).toBe(true);
 expect(Object.isFrozen(index.occurrences[0].event.admission)).toBe(true);
 expect(Object.isFrozen(admission)).toBe(false);
});
test("query terms normalise case, accents, whitespace and match across fields; groups intersect",()=>{
 const index=buildOccurrenceIndex(data({individualEvents:[
  edition("foodMarket","2027-01-02",{name:"Café Market",location:"North Hall",category:"markets"}),
  edition("duckPond","2027-01-03",{name:"Cafe Market",location:"North Hall",category:"fairs"}),
  edition("foodMarket","2027-01-04",{name:"Cafe Market",location:"South Hall",category:"markets"})
 ]}));
 let state=initialFilterState(2027);
 state=reduceFilters(state,{type:"query",value:"  CAFE   NORTH "});
 state=reduceFilters(state,{type:"categories",value:["markets","fairs"]});
 expect(selectOccurrences(index,state).map(o=>o.date)).toEqual(["2027-01-02","2027-01-03"]);
 state=reduceFilters(state,{type:"dates",from:"2027-01-03",to:"2027-01-03"});
 expect(selectOccurrences(index,state).map(o=>o.date)).toEqual(["2027-01-03"]);
 expect(selectOccurrences(index,reduceFilters(state,{type:"clear"}))).toHaveLength(3);
});
test("date range rejects wrong year, impossible and reversed dates; allows one-sided inclusive range",()=>{
 const state=initialFilterState(2027);
 for(const from of ["2026-01-01","2027-02-29","2027-04-31","2027-2-01"])
  expect(()=>reduceFilters(state,{type:"dates",from})).toThrow("Invalid filter date range");
 expect(()=>reduceFilters(state,{type:"dates",from:"2027-03-01",to:"2027-02-01"})).toThrow();
 expect(reduceFilters(state,{type:"dates",to:"2027-12-31"}).from).toBeNull();
});
test("URL state round-trips valid owned filters and preserves unrelated parameters",()=>{
 const state=readFilterUrl(2027,"q=art&cat=fairs&cat=markets&cat=fairs&cat=invalid&from=2027-01-01");
 expect(state.categories).toEqual(["markets","fairs"]);
 const encoded=writeFilterUrl(state,"tracking=keep&q=old&cat=invalid&to=2027-02-01");
 expect(new URLSearchParams(encoded).get("tracking")).toBe("keep");
 expect(readFilterUrl(2027,encoded)).toEqual(state);
 expect(readFilterUrl(2027,"from=2027-02-30&to=2027-03-01").from).toBeNull();
 expect(readFilterUrl(2027,"from=2027-03-01&to=2027-02-01").to).toBeNull();
});
test.each([2026,2027])("real %i index equals existing resolver and contains unique keys",async year=>{
 const annual=await getCalendarData(year),index=buildOccurrenceIndex(annual);
 let expected=0;
 for(let d=new Date(year,0,1,12);d.getFullYear()===year;d=new Date(year,d.getMonth(),d.getDate()+1,12))expected+=getEventsForDate(d,annual).length;
 expect(index.occurrences).toHaveLength(expected);
 expect(new Set(index.occurrences.map(o=>o.id)).size).toBe(expected);
 if(year===2027){
  expect(index.occurrences.filter(o=>o.kind==="explicit")).toHaveLength(623);
  expect(index.occurrences.filter(o=>o.kind==="normal")).toHaveLength(24376);
 }
});
