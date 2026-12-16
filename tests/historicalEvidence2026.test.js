/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batch=json("docs/research/evidence/2026/audit-recheck-2026-11-28.json");
const calendar=json("data/2026/calendar.json");
const archive=readFileSync(batch.archive.path,"utf8");
const lines=archive.split("\n");
const byId=rows=>new Map(rows.map(row=>[row.id,row]));
const locator=ref=>{
 expect(ref.lineStart).toBeGreaterThanOrEqual(1);
 expect(ref.lineEnd).toBeGreaterThanOrEqual(ref.lineStart);
 expect(ref.lineEnd).toBeLessThanOrEqual(lines.length);
 return lines.slice(ref.lineStart-1,ref.lineEnd).join("\n");
};
test("historical 2026 recheck preserves exact archive and source references",()=>{
 expect(createHash("sha1").update("blob "+Buffer.byteLength(archive,"utf8")+"\0").update(archive).digest("hex")).toBe(batch.archive.blobSha);
 const indexed=json("docs/research/evidence/2027/archive-index.json");
 expect(batch.archive.commit).toBe(indexed.snapshotCommit);
 expect(indexed.archives).toContainEqual(expect.objectContaining({path:batch.archive.path,blobSha:batch.archive.blobSha}));
 for(const rows of [batch.sources,batch.observations,batch.claims,batch.decisions])expect(byId(rows).size).toBe(rows.length);
 const sources=byId(batch.sources),observations=byId(batch.observations),claims=byId(batch.claims);
 for(const o of batch.observations){
  expect(o.consultation).toEqual({value:"2026-11-28",precision:"day",basis:"dated audit recheck section"});
  expect(o.recordedOutcome).toBe("historical-reported-retrieval");
  const source=sources.get(o.sourceId);
  expect(source.id).toBe("source:"+source.url);
  expect(locator(o.sourceLocator??o.evidenceRef)).toContain(source.url);
  locator(o.evidenceRef);
 }
 for(const c of batch.claims){
  expect(c.scope.year).toBe(2026);
  expect(c.observationIds.length).toBeGreaterThan(0);
  expect(c.observationIds.every(id=>observations.get(id)?.eventId===c.eventId)).toBe(true);
 }
 for(const d of batch.decisions){
  const refs=d.claimIds.map(id=>claims.get(id));
  expect(refs.every(c=>c.eventId===d.eventId&&c.field===d.field)).toBe(true);
  expect(refs.some(c=>c.relation==="supports"&&JSON.stringify(c.scope)===JSON.stringify(d.scope)&&JSON.stringify(c.normalizedValue)===JSON.stringify(d.selectedValue))).toBe(true);
  expect(d.decisionDate).toBeNull();
  expect(d.verificationState).toBe("historical-reconciliation-not-fresh");
  for(const date of d.scope.dates??[d.scope.date])expect(calendar.individualEvents.some(e=>e.eventId===d.eventId&&e.date===date)).toBe(true);
  locator(d.evidenceRef);
 }
});
test("Duck Pond conflicting hours and booking qualification are not erased",()=>{
 const decision=batch.decisions.find(d=>d.eventId==="duckPondChristmas");
 const related=batch.claims.filter(c=>decision.claimIds.includes(c.id));
 expect(decision.selectedValue).toEqual({opens:"10:00",closes:"15:00"});
 expect(related.filter(c=>c.relation==="contradicts")).toHaveLength(2);
 expect(related.find(c=>c.relation==="qualifies").normalizedValue.publicVisitorWindowEstablished).toBe(false);
 expect(decision.nextReview).toBeTruthy();
 expect(batch.decisions.filter(d=>d.eventId!=="duckPondChristmas")).toHaveLength(9);
});
