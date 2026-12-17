/** @jest-environment node */
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";
import {readFileSync} from "node:fs";
import {publishedPriorityQueue,researchState} from "../scripts/evidence/publishedPriorityQueue.js";
test("live priority queue covers each outstanding claim exactly once, with January first",()=>{
 const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
 const queue=publishedPriorityQueue(inventory,report,batches);
 expect(queue.claims.map(c=>c.claimKey).sort()).toEqual(report.outstanding.map(c=>c.claimKey).sort());
 expect(queue.summary.outstanding).toBe(report.summary.outstanding);
 expect(queue.summary.january+queue.summary.laterDated+queue.summary.undated).toBe(queue.summary.outstanding);
 const dates=queue.claims.map(c=>c.firstAffectedDate??"9999");
 expect(dates).toEqual([...dates].sort());
 expect(queue.claims.every(c=>c.outstanding)).toBe(true);
});

test("deferral expires and changed editorial review invalidates it",()=>{
 const c={claimKey:"key",lastEditorialReview:"2026-12-16"};
 const d=[{claimKey:"key",reviewedOn:"2026-12-16",revisitOn:"2026-12-23"}];
 expect(researchState(c,d,"2026-12-22")).toBe("awaiting-evidence");
 expect(researchState(c,d,"2026-12-23")).toBe("ready");
 expect(researchState({...c,lastEditorialReview:"2026-12-17"},d,"2026-12-18")).toBe("ready");
 expect(researchState({...c,claimKey:"other"},d,"2026-12-18")).toBe("ready");
});


test("Westminster decision-dependent claims remain deferred until the recorded 23 December review date",()=>{
 const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
 const deferrals=JSON.parse(readFileSync("docs/research/evidence/2027/priority-deferrals.json","utf8"));
 const before=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-22"});
 const after=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-23"});
 for(const id of ["berwickStreetMarket","churchStreetMarket","maidaHillMarket"]){
  const prior=before.claims.find(c=>c.productionId===id&&c.field==="exclusions");
  const next=after.claims.find(c=>c.claimKey===prior.claimKey);
  expect(prior).toMatchObject({researchState:"awaiting-evidence",outstanding:true,status:"not-established"});
  expect(next.researchState).toBe("ready");
 }
});


test("fresh operator escalation retains unresolved holiday claims and avoids repeated research until review date",()=>{
 const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
 const deferrals=JSON.parse(readFileSync("docs/research/evidence/2027/priority-deferrals.json","utf8"));
 const before=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-22"});
 const after=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-23"});
 for(const id of ["alfiesAntiques","coventGardenEastColonnadeMarket","canopyMarket","capitalCarbootSunday"]){
  const prior=before.claims.find(c=>c.productionId===id&&c.field==="exclusions");
  expect(prior).toMatchObject({outstanding:true,status:"not-established",researchState:"awaiting-evidence"});
  expect(after.claims.find(c=>c.claimKey===prior.claimKey).researchState).toBe("ready");
 }
});


test("Ruislip first-Sunday holiday hold remains unresolved pending fresh dated programme",()=>{
 const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
 const deferrals=JSON.parse(readFileSync("docs/research/evidence/2027/priority-deferrals.json","utf8"));
 const before=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-22"});
 const after=publishedPriorityQueue(inventory,report,batches,{deferrals,asOf:"2026-12-23"});
 const prior=before.claims.find(c=>c.productionId==="ruislipDuckPondMarket"&&c.field==="exclusions");
 expect(prior).toMatchObject({outstanding:true,status:"not-established",researchState:"awaiting-evidence",value:{dates:["2027-01-03"]}});
 expect(after.claims.find(c=>c.claimKey===prior.claimKey).researchState).toBe("ready");
});
