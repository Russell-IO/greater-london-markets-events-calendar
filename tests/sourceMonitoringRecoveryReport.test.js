/** @jest-environment node */
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {appendMonitoringRunCheckpoint} from "../scripts/evidence/sourceMonitoringRunJournal.js";
import {advanceMonitoringReviewState} from "../scripts/evidence/sourceMonitoringReviewState.js";
import {transitionMonitoringProviderState} from "../scripts/evidence/sourceMonitoringProviderJournal.js";
import {advanceMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
import {inspectMonitoringRecovery} from "../scripts/evidence/sourceMonitoringRecoveryReport.js";
const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
const sha=v=>createHash("sha1").update(JSON.stringify(v)).digest("hex");
const now=1000,holder="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc";
const reviewId="monitoring-review:"+"a".repeat(64),key="source-monitoring:"+"a".repeat(64);
const at=new Date(now).toISOString();
function fixture(){
 const states=Object.fromEntries(kinds.map(k=>[k,newSharedMonitoringState(k)]));
 const advance=jest.fn();
 const reads=jest.fn(async kind=>({state:structuredClone(states[kind]),blobSha:sha(states[kind])}));
 const makeStore=jest.fn(({kind})=>({read:()=>reads(kind),advance}));
 const inspect=overrides=>inspectMonitoringRecovery({enabled:true,storage:{token:"fixture"},makeStore,...overrides});
 return {states,reads,makeStore,advance,inspect};
}
test("disabled report has no side effects",async()=>{
 const f=fixture();
 expect(await f.inspect({enabled:false})).toEqual({status:"disabled"});
 expect(f.makeStore).not.toHaveBeenCalled();
});
test("empty journals produce a stable read-only inventory, not authorization",async()=>{
 const f=fixture(),result=await f.inspect();
 expect(result.status).toBe("no-observed-blocker");
 expect(result.recoveryAuthorized).toBe(false);
 expect(Object.keys(result.snapshots)).toEqual(kinds);
 expect(result.snapshotDigest).toMatch(/^[a-f0-9]{64}$/);
 expect(f.reads).toHaveBeenCalledTimes(14);
 expect((await f.inspect()).snapshotDigest).toBe(result.snapshotDigest);
 expect(f.advance).not.toHaveBeenCalled();
});
test("reports held lease, interrupted run, pending publication and ambiguous provider acceptance",async()=>{
 const f=fixture(),s=f.states;
 s.lease.journal=advanceMonitoringLeaseState(s.lease.journal,{type:"acquire",holder,leaseId,at:now});
 s.runs.journal=appendMonitoringRunCheckpoint(s.runs.journal,{type:"run-started",runId:holder,at:now,decisions:[]});
 s.publication.journal=advanceMonitoringPublicationJournal(s.publication.journal,{type:"prepared",at:now,baseCommit:"b".repeat(40),headCommit:"c".repeat(40),proposalDigest:"d".repeat(64),observationIds:["monitoring:"+"e".repeat(64)]});
 s.reviews.journal=advanceMonitoringReviewState(s.reviews.journal,{type:"reserve",reviewId,at,value:"f".repeat(64)});
 s.reviews.journal=advanceMonitoringReviewState(s.reviews.journal,{type:"attempt",reviewId,at,value:null});
 const record={key,fingerprint:"1".repeat(64),firstAttemptAt:now};
 let p=transitionMonitoringProviderState(s.provider.journal.state,"reserve",record).state;
 p=transitionMonitoringProviderState(p,"accept",{...record,providerId:leaseId}).state;
 s.provider.journal={revision:2,state:p};
 const result=await f.inspect();
 expect(result.reasons).toEqual(["lease-held","run-unresolved","publication-unresolved","notification-uncertain","provider-review-reconciliation"]);
 expect(result.lease).toEqual({holder,leaseId,acquiredAt:now});
 expect(result.latestRun).toMatchObject({runId:holder,status:"running",chargedRequests:0});
 expect(result.publication.status).toBe("prepared");
 expect(result.notifications.ambiguousReviews).toEqual([{reviewId,delivery:"sending",attempts:1,providerReceiptPresent:true}]);
 expect(result.notifications.receiptReviewMismatch).toEqual([reviewId]);
 expect(JSON.stringify(result)).not.toContain(record.fingerprint);
 expect(result.recoveryAuthorized).toBe(false);
 expect(f.advance).not.toHaveBeenCalled();
});
test("rejects observed journal movement instead of presenting a mixed report",async()=>{
 const f=fixture();
 let leaseReads=0;
 f.reads.mockImplementation(async kind=>{
  const state=structuredClone(f.states[kind]);
  if(kind==="lease"&&++leaseReads===2)state.journal=advanceMonitoringLeaseState(state.journal,{type:"acquire",holder,leaseId,at:now});
  return {state,blobSha:sha(state)};
 });
 await expect(f.inspect()).rejects.toThrow("snapshot changed during inspection");
 expect(f.advance).not.toHaveBeenCalled();
});
test("missing or invalid state does not become an empty report",async()=>{
 const f=fixture();
 f.reads.mockRejectedValueOnce(Error("Missing journal"));
 await expect(f.inspect()).rejects.toThrow("Missing journal");
 expect(f.advance).not.toHaveBeenCalled();
});
