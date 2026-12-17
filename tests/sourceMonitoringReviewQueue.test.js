/** @jest-environment node */
import {readFileSync} from "node:fs";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {deriveMonitoringReviewQueue} from "../scripts/evidence/sourceMonitoringReviewQueue.js";

const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const sources=config.sources.slice(0,2);
const anchors=sources.map(s=>({id:s.anchorObservationId,sourceId:s.sourceId,url:s.sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"}));
const initial=()=>anchors.map(anchor=>({schemaVersion:1,year:2027,observations:[anchor],checks:[]}));
const ok={kind:"http",status:200,rawDigest:"a".repeat(64),extraction:{quality:"complete",version:"fixture-v1",years:[2027],facts:[{scope:"edition",field:"hours",value:"10:00–15:00"}]}};
const missing={kind:"http",status:404};
function append(batches,day,result,index=0,claim="one"){
 const anchor=anchors[index];
 return prepareMonitoringEvidence({config,batches,report:{rows:[{claimKey:claim,productionId:"event-"+claim,verification:{observationIds:[anchor.id]}}]},sourceId:anchor.sourceId,targetYear:2027,consultedAt:"2026-12-"+day+"T12:00:00Z",result}).batches;
}
test("groups repeated findings and accumulates affected identities without editing evidence",()=>{
 let batches=append(initial(),23,ok);
 batches=append(batches,24,missing);
 const first=deriveMonitoringReviewQueue(batches)[0];
 batches=append(batches,25,{kind:"budget-deferred"});
 batches=append(batches,26,missing,0,"two");
 const before=JSON.stringify(batches);
 const queue=deriveMonitoringReviewQueue(batches);
 expect(queue).toHaveLength(1);
 expect(queue[0]).toMatchObject({id:first.id,kind:"not-found",sourceId:anchors[0].sourceId,candidateClaimKeys:["one","two"],candidateProductionIds:["event-one","event-two"]});
 expect(queue[0].observationIds).toHaveLength(2);
 expect(queue[0].lastObservedAt).toBe("2026-12-26T12:00:00Z");
 expect(deriveMonitoringReviewQueue(JSON.parse(before))).toEqual(queue);
 expect(JSON.stringify(batches)).toBe(before);
});
test("recovery and recurrence create separate leads without resolving earlier ones",()=>{
 let batches=append(initial(),23,ok);
 batches=append(batches,24,missing);
 batches=append(batches,25,ok);
 batches=append(batches,26,missing);
 const queue=deriveMonitoringReviewQueue(batches);
 expect(queue.map(q=>q.kind)).toEqual(["not-found","recovery","not-found"]);
 expect(queue[0].dedupKey).toBe(queue[2].dedupKey);
 expect(queue[0].id).not.toBe(queue[2].id);
});
test("different sources do not coalesce and batch order does not affect projection",()=>{
 let batches=append(initial(),23,missing);
 batches=append(batches,23,missing,1);
 const queue=deriveMonitoringReviewQueue(batches);
 expect(queue).toHaveLength(2);
 expect(new Set(queue.map(q=>q.sourceId)).size).toBe(2);
 expect(deriveMonitoringReviewQueue([...batches].reverse())).toEqual(queue);
});
test("isolated transient errors and deferrals do not create review findings",()=>{
 let batches=append(initial(),23,{kind:"http",status:503});
 batches=append(batches,24,{kind:"access-refused"});
 expect(deriveMonitoringReviewQueue(batches)).toEqual([]);
});
test("rejects duplicate records, missing history, and tampered dedup keys",()=>{
 let batches=append(initial(),23,ok);
 batches=append(batches,24,missing);
 const [batch,other]=batches;
 const [anchor,first,last]=batch.observations;
 expect(()=>deriveMonitoringReviewQueue([batch,batch])).toThrow("duplicate");
 expect(()=>deriveMonitoringReviewQueue([{...batch,observations:[anchor,last]},other])).toThrow("chain");
 const bad={...last,monitoring:{...last.monitoring,review:{...last.monitoring.review,dedupKey:"f".repeat(64)}}};
 expect(()=>deriveMonitoringReviewQueue([{...batch,observations:[anchor,first,bad]},other])).toThrow("finding");
});
