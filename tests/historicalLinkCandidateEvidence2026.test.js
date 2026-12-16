/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const batch=json("docs/research/evidence/2026/audit-link-and-candidate-dispositions-2026.json");
const archive=readFileSync(batch.archive.path,"utf8"),lines=archive.split("\n");
const locator=ref=>lines.slice(ref.lineStart-1,ref.lineEnd).join("\n");
test("historical link audit retains known outcomes without manufacturing missing URLs",()=>{
 expect(createHash("sha1").update("blob "+Buffer.byteLength(archive,"utf8")+"\0").update(archive).digest("hex")).toBe(batch.archive.blobSha);
 const index=json("docs/research/evidence/2027/archive-index.json");
 expect(index.snapshotCommit).toBe(batch.archive.commit);
 expect(index.archives).toContainEqual(expect.objectContaining({path:batch.archive.path,blobSha:batch.archive.blobSha}));
 const audit=batch.linkAudit;
 expect(audit.counts.reduce((n,r)=>n+r.count,0)).toBe(audit.total);
 expect(audit.total).toBe(58);
 expect(audit.mismatches).toHaveLength(3);
 for(const row of audit.mismatches){
  expect(row.requestedDate).not.toBe(row.displayedDate);
  expect(row.requestedUrl).toBeNull();expect(row.resolvedUrl).toBeNull();expect(row.httpStatus).toBeNull();
  expect(locator(row.evidenceRef)).not.toBe("");
 }
 expect(audit.stableDestinations).toHaveLength(10);
 for(const d of audit.stableDestinations){
  expect(d.sourceId).toBe("source:"+d.selectedUrl);
  expect(locator(d.evidenceRef)).toContain(d.selectedUrl);
  expect(d.consultation.value).toBeNull();
  expect(d.reportedOutcome).toBe("opened-successfully");
 }
});
test("historical excluded and held candidates remain separate from production identities",()=>{
 expect(batch.candidates).toHaveLength(7);
 expect(new Set(batch.candidates.map(c=>c.id)).size).toBe(7);
 for(const c of batch.candidates){
  expect(c.productionId).toBeNull();
  expect(c.decisionDate).toBeNull();
  expect(c.consultation.value).toBe("2026-11-28");
  expect(locator(c.evidenceRef)).not.toBe("");
  for(const r of c.sourceReferences){
   const source=batch.sources.find(s=>s.id===r.sourceId);
   expect(locator(r.evidenceRef)).toContain(source.url);
  }
  if(c.sourceReferences.length===0)expect(c.sourceGap).toBeTruthy();
  if(c.status==="held")expect(c.nextReview).toBeTruthy();
 }
 expect(batch.candidates.filter(c=>c.status==="held").map(c=>c.candidateKey)).toEqual(["winter-arts-exhibition","w3-community-day"]);
 const winter=batch.candidates.find(c=>c.candidateKey==="winter-arts-exhibition");
 expect(winter.publicDays).toBeNull();expect(winter.hours).toBeNull();expect(winter.dates).toBeUndefined();
 expect(winter.dateEnvelope.end).toBe("2027-02-16");
});
