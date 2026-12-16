/** @jest-environment node */
import {readFileSync} from "node:fs";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batch=json("docs/research/evidence/2026/audit-festive-and-remaining-rule-2026.json"),previous=json(batch.relatedObservationBatch),calendar=json("data/2026/calendar.json");
test("festive and remaining standing rule decisions reuse recorded observations and retain missing provenance",()=>{
 expect(batch.archive).toEqual(previous.archive);
 expect(batch.sources).toEqual([]);
 const observations=new Map([...previous.observations,...batch.observations].map(o=>[o.id,o]));
 expect(observations.size).toBe(previous.observations.length+batch.observations.length);
 const claims=new Map(batch.claims.map(c=>[c.id,c]));
 for(const o of batch.observations){
  expect(o.sourceId).toBeNull();expect(o.sourceGap).toBeTruthy();
  expect(o.consultation.value).toBeNull();expect(o.recordedOutcome).toBe("historical-reported-summary");
 }
 for(const c of batch.claims){
  expect(c.observationIds.length).toBeGreaterThan(0);
  expect(c.observationIds.every(id=>observations.get(id)?.eventId===c.eventId)).toBe(true);
 }
 for(const d of batch.decisions){
  expect(d.claimIds.map(id=>claims.get(id))).toContainEqual(expect.objectContaining({eventId:d.eventId,scope:d.scope,field:d.field,normalizedValue:d.selectedValue,relation:"supports"}));
  expect(d.decisionDate).toBeNull();
  expect(d.verificationState).toBe("historical-reconciliation-not-fresh");
 }
});
test("eight festive dates, separate weekday hours and no December duplicate",()=>{
 const dates=calendar.individualEvents.filter(e=>e.eventId==="duckPondChristmas").map(e=>e.date);
 const selected=batch.decisions.find(d=>d.eventId==="duckPondChristmas"&&d.field==="dates");
 expect(selected.selectedValue).toEqual(dates);
 const weekday=batch.decisions.find(d=>d.eventId==="duckPondChristmas"&&d.field==="hours");
 expect(weekday.scope.dates).toEqual(["2026-12-21","2026-12-22","2026-12-23","2026-12-24"]);
 expect(weekday.claimIds.map(id=>batch.claims.find(c=>c.id===id).relation)).toEqual(["supports","contradicts","qualifies"]);
 expect(calendar.monthlyEvents.find(e=>e.eventId==="duckPond").exclude).toEqual(batch.decisions.find(d=>d.eventId==="duckPond").selectedValue);
 expect(calendar.monthlyEvents.find(e=>e.eventId==="foodSt").sunday).toBe(batch.decisions.find(d=>d.eventId==="foodSt"&&d.field==="recurrence").selectedValue.sunday);
});

test("remaining car boot and antiques hours are retained without claiming an exact historical source",()=>{
 for(const [eventId,opens,closes] of [["carBoot","06:30","12:30"],["antiques","09:00","15:00"]]){
  const d=batch.decisions.find(d=>d.eventId===eventId&&d.field==="hours");
  expect(d.scope).toEqual({year:2026,kind:"normal-series"});
  expect(d.selectedValue).toEqual({opens,closes});
  expect(d.nextReview).toBeTruthy();
  const c=batch.claims.find(c=>c.id===d.claimIds[0]);
  const o=batch.observations.find(o=>o.id===c.observationIds[0]);
  expect(o.sourceId).toBeNull();expect(o.consultation.precision).toBe("unknown");
 }
});
