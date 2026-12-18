/** @jest-environment node */
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {extractMonitoringSource} from "../scripts/evidence/sourceMonitoringExtractors.js";
import {classifyObservation,scopedFingerprint} from "../scripts/evidence/sourceMonitoringDetector.js";

const sourceId="source:https://duckpondmarket.com/events?category=Ruislip";
// Synthetic cards reflect the rendered information structure, not actual
// market announcements. HTML tags are illustrative until raw DOM validated.
const card=(date,title="Ruislip Illustrative Market",hours="10:00 am 3:00 pm 10:00 15:00",description="Illustrative details")=>
 "<article><p>Ruislip</p><h1>"+title+"</h1><ul><li>"+date+"</li><li>"+hours+"</li><li>Duck Pond Ruislip (map)</li><li>Google Calendar ICS</li></ul><p>"+description+"</p><p>View Event →</p></article>";
const html=({upcoming=card("Sunday 20 December 2026"),archive=card("Sunday 18 January 2026")+card("Saturday 20 December 2025"),noise="Menu"}={})=>
 "<html><body><nav>"+noise+"</nav><main><p>Filtering by: Ruislip</p>"+upcoming+"<hr>"+archive+"</main><footer>Copyright 2027</footer></body></html>";
const response=markup=>{
 const body=Buffer.from(markup);
 return {kind:"http",status:200,body,contentType:"text/html; charset=utf-8",rawDigest:createHash("sha256").update(body).digest("hex")};
};
const extract=markup=>extractMonitoringSource(sourceId,response(markup));
const run=(markup,previous=null,consultedAt="2027-07-01T10:00:00Z",targetYear=2027)=>{
 const result=response(markup);
 return classifyObservation({sourceId,targetYear,consultedAt,previous,result:{...result,extraction:extractMonitoringSource(sourceId,result)}});
};

test("separate source-listed upcoming and archive scopes without inventing a target year",()=>{
 const out=extract(html());
 expect(out).toMatchObject({quality:"complete",scopeKind:"multi-year-listing",years:[2025,2026]});
 expect(out.facts.filter(f=>f.field==="date").map(f=>f.value)).toEqual(["2026-12-20","2026-01-18","2025-12-20"]);
 expect(out.facts.some(f=>f.scope.startsWith("ruislip-listing:archive:2026-01-18:")&&f.field==="hours"&&f.value==="10:00–15:00")).toBe(true);
 expect(scopedFingerprint(extract(html({noise:"different menu"})))).toEqual(scopedFingerprint(out));
 expect(JSON.stringify(out)).not.toContain("Copyright");
});

test("historical correction remains detectable even when target year is not announced",()=>{
 const first=run(html());
 expect(first.observation).toMatchObject({content:"baseline-established",targetYearCoverage:"not-established",editorialStatus:"not-reviewed"});
 const revised=html({archive:card("Sunday 18 January 2026","Ruislip Illustrative Market","11:00 am 3:00 pm 11:00 15:00")+card("Saturday 20 December 2025")});
 const next=run(revised,first.state,"2027-07-02T10:00:00Z");
 expect(next.review).toMatchObject({kind:"meaningful-change",targetYearCoverage:"not-established",editorialStatus:"not-reviewed"});
 expect(next.state.baseline.years).toEqual([2025,2026]);
 const added=run(html({upcoming:card("Sunday 3 January 2027")}),next.state,"2027-07-03T10:00:00Z");
 expect(added.review).toMatchObject({kind:"meaningful-change",targetYearCoverage:"present-in-extraction"});
 const conditional=classifyObservation({sourceId,targetYear:2027,consultedAt:"2027-07-04T10:00:00Z",previous:first.state,result:{kind:"http",status:304,conditionalBaselineDigest:first.state.baseline.rawDigest}});
 expect(conditional.observation).toMatchObject({content:"unchanged",targetYearCoverage:"not-established"});
});

test("reject missing filter, ambiguous boundary, invalid weekday, contradictory hours and duplicate listings",()=>{
 for(const markup of [
  html().replace("Filtering by: Ruislip","Filtering by: Chiswick"),
  html().replace("<hr>",""),
  html().replace("<hr>","<hr><hr>"),
  html({upcoming:card("Monday 20 December 2026")}),
  html({upcoming:card("Sunday 20 December 2026","Ruislip Illustrative Market","10:00 am 3:00 pm 11:00 15:00")}),
  html({archive:card("Sunday 18 January 2026")+card("Sunday 18 January 2026")}),
  html({archive:""}),
  html().replace("View Event →","Details")
 ]){
  expect(extract(markup).quality).toBe("partial");
  expect(scopedFingerprint(extract(markup))).toBeNull();
 }
});

test("removal and source archive rollover are review leads, not cancellation or actual occurrence",()=>{
 const first=run(html());
 const next=run(html({upcoming:card("Sunday 3 January 2027"),archive:card("Sunday 20 December 2026")+card("Sunday 18 January 2026")}),first.state,"2027-07-02T10:00:00Z");
 expect(next.review.kind).toBe("meaningful-change");
 expect(next.observation.editorialStatus).toBe("not-reviewed");
 expect(JSON.stringify(next)).not.toMatch(/cancelled|occurred/);
});

test("multiple distinct same-day sessions remain separate",()=>{
 const out=extract(html({upcoming:card("Sunday 20 December 2026")+card("Sunday 20 December 2026","Ruislip Illustrative Market","4:00 pm 9:00 pm 16:00 21:00")}));
 expect(out.quality).toBe("complete");
 expect(new Set(out.facts.filter(f=>f.field==="date"&&f.value==="2026-12-20").map(f=>f.scope)).size).toBe(2);
});
