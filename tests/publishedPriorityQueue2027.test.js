/** @jest-environment node */
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";
import {publishedPriorityQueue} from "../scripts/evidence/publishedPriorityQueue.js";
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
