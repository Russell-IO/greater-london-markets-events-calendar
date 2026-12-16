/** @jest-environment node */
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";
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
