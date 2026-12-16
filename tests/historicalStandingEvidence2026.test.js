/** @jest-environment node */
import {readFileSync} from "node:fs";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batch=json("docs/research/evidence/2026/audit-standing-schedule-2026.json");
const calendar=json("data/2026/calendar.json");
const lines=readFileSync(batch.archive.path,"utf8").split("\n");
test("2026 standing history uses scoped claims and documented consultation precision",()=>{
 const index=json("docs/research/evidence/2027/archive-index.json");
 expect(index.snapshotCommit).toBe(batch.archive.commit);
 expect(index.archives).toContainEqual(expect.objectContaining({path:batch.archive.path,blobSha:batch.archive.blobSha}));
 for(const rows of [batch.sources,batch.observations,batch.claims,batch.decisions])expect(new Set(rows.map(r=>r.id)).size).toBe(rows.length);
 const observations=new Map(batch.observations.map(o=>[o.id,o])),claims=new Map(batch.claims.map(c=>[c.id,c]));
 for(const o of batch.observations){
  const s=batch.sources.find(s=>s.id===o.sourceId);
  expect(s.id).toBe("source:"+s.url);
  expect(lines.slice(o.sourceLocator.lineStart-1,o.sourceLocator.lineEnd).join("\n")).toContain(s.url);
  expect(o.recordedOutcome).toBe("historical-reported-retrieval");
  expect(o.consultation.value===null?o.consultation.precision==="unknown":o.consultation.value==="2026-11-27"&&o.consultation.precision==="day").toBe(true);
 }
 for(const c of batch.claims){
  expect(c.scope.year).toBe(2026);
  expect(c.observationIds.length).toBeGreaterThan(0);
  expect(c.observationIds.every(id=>observations.get(id)?.eventId===c.eventId)).toBe(true);
 }
 for(const d of batch.decisions){
  expect(d.claimIds.map(id=>claims.get(id))).toContainEqual(expect.objectContaining({eventId:d.eventId,scope:d.scope,field:d.field,normalizedValue:d.selectedValue,relation:"supports"}));
  expect(d.decisionDate).toBeNull();
  expect(d.verificationState).toBe("historical-reconciliation-not-fresh");
  const rule=[...calendar.monthlyEvents,...calendar.weeklyEvents].find(r=>r.eventId===d.eventId);
  expect(rule).toBeDefined();
  if(d.field==="recurrence"&&d.selectedValue.frequency==="monthly")expect(rule.sunday).toBe(d.selectedValue.sunday);
  if(d.field==="recurrence"&&d.selectedValue.frequency==="weekly")expect(calendar.weeklyEvents).toContainEqual(rule);
  if(d.field==="exceptions")expect(rule.exclude).toEqual(d.selectedValue);
 }
});
test("seasonal and edition exceptions remain distinct from standing rules",()=>{
 const flowers=batch.decisions.filter(d=>d.eventId==="flowers"&&d.field==="hours");
 expect(flowers.find(d=>d.scope.kind==="date")).toMatchObject({scope:{year:2026,kind:"date",date:"2026-12-06"},selectedValue:{opens:"09:00",closes:"15:30"}});
 expect(calendar.monthlyEvents.find(r=>r.eventId==="flowers").overridesByDate["2026-12-06"].time).toBe("09:00–15:30");
 expect(flowers.find(d=>d.scope.kind==="normal-series").selectedValue.seasonal).toHaveLength(2);
 expect(batch.observations.filter(o=>o.consultation.value===null).map(o=>o.eventId)).toEqual(["flowers","flowers"]);
 expect(batch.decisions.some(d=>d.eventId==="duckPondChristmas")).toBe(false);
 expect(batch.sources.find(s=>s.publisher==="Chiswick Calendar").authority).toBe("secondary");
});
