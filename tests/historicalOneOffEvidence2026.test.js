/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batch=json("docs/research/evidence/2026/audit-one-off-events-2026.json");
const archive=readFileSync(batch.archive.path,"utf8"),lines=archive.split("\n");
const schedule=json("data/2026/calendar.json").individualEvents;
const locator=ref=>lines.slice(ref.lineStart-1,ref.lineEnd).join("\n");
test("historical one-off records retain exact archive, source gaps, and date scope",()=>{
 expect(createHash("sha1").update("blob "+Buffer.byteLength(archive,"utf8")+"\0").update(archive).digest("hex")).toBe(batch.archive.blobSha);
 const index=json("docs/research/evidence/2027/archive-index.json");
 expect(index.snapshotCommit).toBe(batch.archive.commit);
 expect(index.archives).toContainEqual(expect.objectContaining({path:batch.archive.path,blobSha:batch.archive.blobSha}));
 for(const rows of [batch.sources,batch.observations,batch.claims,batch.decisions])expect(new Set(rows.map(r=>r.id)).size).toBe(rows.length);
 const observations=new Map(batch.observations.map(o=>[o.id,o])),claims=new Map(batch.claims.map(c=>[c.id,c]));
 for(const o of batch.observations){
  expect(locator(o.evidenceRef)).not.toBe("");
  if(o.sourceId===null){expect(o.sourceGap).toBeTruthy();expect(o.sourceLocator).toBeUndefined();}
  else {const s=batch.sources.find(s=>s.id===o.sourceId);expect(s.id).toBe("source:"+s.url);expect(locator(o.sourceLocator)).toContain(s.url);}
  expect(o.consultation.value===null?o.consultation.precision==="unknown":o.consultation.value==="2026-11-28"&&o.consultation.precision==="day").toBe(true);
  expect(o.recordedOutcome).toBe("historical-reported-retrieval");
 }
 for(const c of batch.claims){
  expect(c.scope.year).toBe(2026);
  expect(c.observationIds.length).toBeGreaterThan(0);
  expect(c.observationIds.every(id=>observations.get(id)?.eventId===c.eventId)).toBe(true);
 }
 for(const d of batch.decisions){
  const refs=d.claimIds.map(id=>claims.get(id));
  expect(d.decisionDate).toBeNull();
  expect(d.verificationState).toBe("historical-reconciliation-not-fresh");
  if(d.status==="selected"){
   expect(refs).toContainEqual(expect.objectContaining({eventId:d.eventId,scope:d.scope,field:d.field,relation:"supports",normalizedValue:d.selectedValue}));
   for(const date of d.scope.dates??[d.scope.date])expect(schedule.some(e=>e.eventId===d.eventId&&e.date===date)).toBe(true);
  }else{
   expect(d.status).toBe("held");expect(d.nextReview).toBeTruthy();expect(d.selectedValue).toBeNull();
   expect(refs).toContainEqual(expect.objectContaining({relation:"does-not-establish",scope:d.scope}));
  }
 }
});
test("unsupported Open Art date and separate Winter Fair sessions remain explicit",()=>{
 expect(batch.observations.find(o=>o.eventId==="openArtMarket").sourceId).toBeNull();
 expect(batch.decisions.find(d=>d.status==="held").scope.date).toBe("2026-08-30");
 expect(schedule.some(e=>e.eventId==="openArtMarket"&&e.date==="2026-08-30")).toBe(false);
 for(const d of batch.decisions.filter(d=>d.eventId==="winterFair"&&d.field==="hours")){
  const e=schedule.find(e=>e.eventId===d.eventId&&e.date===d.scope.date);
  expect(e.overrides.time).toBe(d.selectedValue.opens+"–"+d.selectedValue.closes);
 }
});
