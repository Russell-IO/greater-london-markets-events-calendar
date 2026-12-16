import {mountCalendarSearch} from "../js/core/calendarSearch.js";
import {getCalendarData} from "../js/data/index.js";
import {selectOccurrenceMatches} from "../js/core/filterState.js";
let controller;
beforeEach(()=>{
 document.body.innerHTML='<div id="filters"></div><p id="results"></p><p id="coverage"></p><div id="calendar"></div>';
 window.history.replaceState(null,"","/?keep=yes#month5");
});
afterEach(()=>{controller?.dispose();controller=undefined;window.history.replaceState(null,"","/");});
function mount(data){controller=mountCalendarSearch(data,{root:document.getElementById("filters"),status:document.getElementById("results"),coverage:document.getElementById("coverage"),now:()=>new Date(data.year,5,15,12)});}
function query(text){const node=document.getElementById("filter-query");node.value=text;node.dispatchEvent(new Event("input",{bubbles:true}));}
const text=id=>document.getElementById(id).textContent;
test("real 2026 initial parity, search, empty results and clear",async()=>{
 mount(await getCalendarData(2026));
 expect(document.querySelectorAll(".event")).toHaveLength(141);
 expect(text("results")).toContain("141 matching");
 query("Duck Pond Christmas Market");
 expect(document.querySelectorAll(".event")).toHaveLength(8);
 expect(window.location.hash).toBe("#month5");
 expect(new URLSearchParams(location.search).get("keep")).toBe("yes");
 query("no-such-event-abcdef");expect(text("results")).toContain("No matching events");
 expect(document.querySelectorAll(".event")).toHaveLength(0);
 expect(document.querySelectorAll(".month")).toHaveLength(12);
 expect(document.getElementById("today")).not.toBeNull();
 [...document.querySelectorAll("button")].find(b=>b.textContent==="Clear all filters").click();
 expect(document.querySelectorAll(".event")).toHaveLength(141);
});
test("dense 2027 retains lazy normal groups, review distinctions and deep-link filter state",async()=>{
 window.history.replaceState(null,"","/?q=art#month5");
 mount(await getCalendarData(2027));
 expect(document.getElementById("filter-query").value).toBe("art");
 expect(text("results")).toContain("usual market patterns");
 expect(text("results")).toContain("hidden while filtering");
 expect(document.querySelectorAll(".schedule-exception-reviews")).toHaveLength(0);
 controller.clear();
 expect(document.querySelectorAll(".event")).toHaveLength(627);
 expect([...document.querySelectorAll(".normal-schedules")].reduce((n,g)=>n+Number(g.dataset.count),0)).toBe(24368);
 expect(document.querySelectorAll(".schedule-exception-reviews").length).toBeGreaterThan(0);
 const group=document.querySelector(".normal-schedules");group.open=true;group.dispatchEvent(new Event("toggle"));
 expect(group.querySelectorAll(".event").length).toBeGreaterThan(0);
 window.history.replaceState(null,"","/?q=chiswick#month5");window.dispatchEvent(new PopStateEvent("popstate"));
 expect(document.getElementById("filter-query").value).toBe("chiswick");
 expect(text("coverage")).toContain("verified boroughs");
});
test("price certainty and source links appear on matched records; names render safely",()=>{
 const data={year:2027,monthlyEvents:[],weeklyEvents:[],individualEvents:[{date:"2027-01-02",eventId:"foodMarket",overrides:{name:"<img src=x onerror=alert(1)>",location:"Fixture Hall",admission:{status:"paid",currency:"GBP",evidence:{verification:"verified",url:"https://example.com/price"},options:[{label:"Adult",audience:"general",purpose:"admission",status:"paid",price:{kind:"range",minPence:500,maxPence:1500},mandatoryFeePence:100}]}}}]};
 window.history.replaceState(null,"","/?maxPrice=1000");mount(data);
 const card=document.querySelector(".event");
 expect(card.textContent).toContain("possible price match");
 expect(card.textContent).toContain("plus £1.00 mandatory fee");
 expect(card.querySelector("img")).toBeNull();
 expect(card.textContent).toContain("<img");
 expect([...card.querySelectorAll("a")].some(a=>a.href==="https://example.com/price")).toBe(true);
 expect(card.dataset.occurrenceId).toBeTruthy();
});

test("filtered results can jump to their first actual calendar entry and hide the jump on reset",async()=>{
 mount(await getCalendarData(2026));
 const jump=document.querySelector(".filter-first-match");
 expect(jump.hidden).toBe(true);
 query("Duck Pond Christmas Market");
 const first=selectOccurrenceMatches(controller.index,controller.getState())[0].occurrence;
 expect(jump.hidden).toBe(false);
 jump.click();
 expect(document.activeElement.dataset.occurrenceId).toBe(first.id);
 expect(document.activeElement.closest(".day").dataset.date).toBe(first.date);
 query("no-such-event-abcdef");expect(jump.hidden).toBe(true);
 controller.clear();expect(jump.hidden).toBe(true);
 controller.dispose();expect(document.querySelector(".filter-first-match")).toBeNull();
 controller=undefined;
});
test("first-match jump opens a lazy regular market group and immediately focuses its actual card",async()=>{
 mount(await getCalendarData(2027));
 const normal=controller.index.occurrences.find(o=>o.kind==="normal");
 window.history.replaceState(null,"","/?q="+encodeURIComponent(normal.event.name)+"&from="+normal.date+"&to="+normal.date);
 window.dispatchEvent(new PopStateEvent("popstate"));
 const first=selectOccurrenceMatches(controller.index,controller.getState())[0].occurrence;
 expect(first.kind).toBe("normal");
 const jump=document.querySelector(".filter-first-match");expect(jump.hidden).toBe(false);
 jump.click();
 const group=document.activeElement.closest(".normal-schedules");
 expect(group.open).toBe(true);
 expect(document.activeElement.dataset.occurrenceId).toBe(first.id);
 expect(document.activeElement.closest(".day").dataset.date).toBe(first.date);
 const before=group.querySelectorAll(".event").length;
 group.dispatchEvent(new Event("toggle"));
 expect(group.querySelectorAll(".event")).toHaveLength(before);
});
