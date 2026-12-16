/** @jest-environment node */
import {readFileSync,readdirSync} from "node:fs";
const dir="docs/research/evidence/2026";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batches=readdirSync(dir).filter(n=>n.endsWith(".json")).sort().map(n=>json(dir+"/"+n));
const calendar=json("data/2026/calendar.json");
const observations=batches.flatMap(b=>b.observations??[]),claims=batches.flatMap(b=>b.claims??[]),decisions=batches.flatMap(b=>b.decisions??[]),sources=batches.flatMap(b=>b.sources??[]);
const selected=decisions.filter(d=>d.status==="selected");
const matchesDate=(d,e)=>d.eventId===e.eventId&&(d.scope.dates??[d.scope.date]).includes(e.date);
const link=batches.find(b=>b.linkAudit);
test("historical schedule migration covers all explicit date pairs and recurrence rules",()=>{
 expect(batches).toHaveLength(5);
 expect(calendar.individualEvents).toHaveLength(22);
 for(const e of calendar.individualEvents)for(const field of ["dates","hours"]){
  expect(selected.some(d=>d.field===field&&matchesDate(d,e))).toBe(true);
 }
 const rules=[...calendar.monthlyEvents,...calendar.weeklyEvents];
 expect(rules).toHaveLength(7);
 for(const r of rules)for(const field of ["recurrence","hours"]){
  expect(selected.some(d=>d.eventId===r.eventId&&d.field===field&&d.scope.kind==="normal-series")).toBe(true);
 }
 expect(new Set(selected.map(d=>d.eventId))).toEqual(new Set([...calendar.individualEvents,...rules].map(e=>e.eventId)));
});
test("combined archive references and historical gaps stay explicit without duplicate claim identities",()=>{
 for(const rows of [observations,claims,decisions])expect(new Set(rows.map(r=>r.id)).size).toBe(rows.length);
 const sourceIds=new Set(sources.map(s=>s.id));
 for(const s of sources)expect(s.id).toBe("source:"+s.url);
 for(const o of observations){
  if(o.sourceId===null)expect(o.sourceGap).toBeTruthy();
  else expect(sourceIds.has(o.sourceId)).toBe(true);
 }
 const byObservation=new Map(observations.map(o=>[o.id,o])),byClaim=new Map(claims.map(c=>[c.id,c]));
 for(const c of claims)expect(c.observationIds.every(id=>byObservation.get(id)?.eventId===c.eventId)).toBe(true);
 for(const d of selected)expect(d.claimIds.map(id=>byClaim.get(id))).toContainEqual(expect.objectContaining({eventId:d.eventId,field:d.field,scope:d.scope,relation:"supports",normalizedValue:d.selectedValue}));
 expect({sources:sources.length,distinctSources:sourceIds.size,observations:observations.length,unknownSource:observations.filter(o=>o.sourceId===null).length,unknownDate:observations.filter(o=>o.consultation.value===null).length,claims:claims.length,decisions:decisions.length,selected:selected.length,held:decisions.filter(d=>d.status==="held").length,contradictions:claims.filter(c=>c.relation==="contradicts").length}).toEqual({sources:35,distinctSources:27,observations:29,unknownSource:6,unknownDate:10,claims:45,decisions:40,selected:39,held:1,contradictions:3});
 expect(link.linkAudit.total).toBe(58);
 expect(link.linkAudit.mismatches).toHaveLength(3);
 expect(link.linkAudit.stableDestinations).toHaveLength(10);
 expect(link.candidates.filter(c=>c.status==="held")).toHaveLength(2);
 expect(link.candidates.filter(c=>c.status==="excluded")).toHaveLength(5);
 expect(link.candidates.filter(c=>c.sourceGap)).toHaveLength(4);
});
