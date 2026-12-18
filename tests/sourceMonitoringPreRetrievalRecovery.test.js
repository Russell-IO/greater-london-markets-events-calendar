/** @jest-environment node */
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringReviewState} from "../scripts/evidence/sourceMonitoringReviewState.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {appendMonitoringRunCheckpoint} from "../scripts/evidence/sourceMonitoringRunJournal.js";
import {inspectMonitoringRecovery} from "../scripts/evidence/sourceMonitoringRecoveryReport.js";
import {recoverPreRetrievalMonitoringRun,recoverInterruptedMonitoringRun,recoverFinishedMonitoringLease,recoverUnstartedMonitoringLease} from "../scripts/evidence/sourceMonitoringPreRetrievalRecovery.js";
import {monitoringRequestState} from "../scripts/evidence/sourceMonitoringLedger.js";
import {inspectInterruptedMonitoringEvidence} from "../scripts/evidence/sourceMonitoringInterruptedEvidence.js";
import {createMonitoringWorkerVerifier} from "../scripts/evidence/sourceMonitoringWorkerVerification.js";
const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
const sha=v=>createHash("sha1").update(JSON.stringify(v)).digest("hex");
const holder="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc",now=1000;
function fixture(){
 const states=Object.fromEntries(kinds.map(k=>[k,newSharedMonitoringState(k)]));
 states.lease.journal=advanceMonitoringLeaseState(states.lease.journal,{type:"acquire",holder,leaseId,at:now});
 states.runs.journal=appendMonitoringRunCheckpoint(states.runs.journal,{type:"run-started",runId:holder,at:now,decisions:[]});
 const read=async kind=>({state:structuredClone(states[kind]),blobSha:sha(states[kind])});
 const advance=jest.fn(async(kind,change)=>{
  if(change.expectedBlobSha!==sha(states[kind])||change.expectedRevision!==states[kind].journal.revision)throw Error("Stale CAS");
  states[kind].journal=kind==="runs"?appendMonitoringRunCheckpoint(states[kind].journal,change.event):advanceMonitoringLeaseState(states[kind].journal,change.event);
  return read(kind);
 });
 const makeStore=({kind})=>({read:()=>read(kind),advance:change=>advance(kind,change)});
 const verify=jest.fn(async()=>({holder,leaseId,runId:123,attempt:1,conclusion:"failure"}));
 const makeVerifier=jest.fn(()=>verify);
 const storage={token:"fixture"};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const recover=async overrides=>{
  const report=await inspect();
  return recoverPreRetrievalMonitoringRun({enabled:true,storage,makeStore,makeVerifier,clock:()=>2000,approval:{exclusiveRecoveryConfirmed:true,snapshotDigest:report.snapshotDigest,evidenceDigest:"a".repeat(64),evidenceRef:"review/123"},...overrides});
 };
 return {states,advance,makeStore,makeVerifier,verify,recover,inspect};
}
test("explicitly reviewed pre-retrieval recovery reconciles run before lease",async()=>{
 const f=fixture(),result=await f.recover();
 expect(result).toMatchObject({status:"reconciled",runId:holder});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["runs","lease"]);
 expect(f.verify).toHaveBeenCalledTimes(2);
 expect((await f.inspect()).status).toBe("no-observed-blocker");
});
test("no mutation when disabled, proof rejected or approval stale",async()=>{
 const f=fixture();
 expect(await f.recover({enabled:false})).toEqual({status:"disabled"});
 await expect(f.recover({approval:{exclusiveRecoveryConfirmed:true,snapshotDigest:"b".repeat(64),evidenceDigest:"a".repeat(64),evidenceRef:"review/123"}})).rejects.toThrow("snapshot is stale");
 f.verify.mockRejectedValueOnce(Error("worker still running"));
 await expect(f.recover()).rejects.toThrow("worker still running");
 expect(f.advance).not.toHaveBeenCalled();
});
test("interrupted source intent requires separate reconciliation",async()=>{
 const f=fixture(),sourceId="source:https://example.org";
 f.states.runs=newSharedMonitoringState("runs");
 f.states.runs.journal=appendMonitoringRunCheckpoint(f.states.runs.journal,{type:"run-started",runId:holder,at:now,decisions:[{sourceId,dueAt:now,lastReservationAt:null,reason:"selected"}]});
 f.states.runs.journal=appendMonitoringRunCheckpoint(f.states.runs.journal,{type:"source-started",runId:holder,at:now,sourceId});
 await expect(f.recover()).rejects.toThrow("separate evidence or provider reconciliation");
 expect(f.advance).not.toHaveBeenCalled();
});
test("failed lease write leaves reconciled run and held lease for new review",async()=>{
 const f=fixture(),original=f.advance.getMockImplementation();
 f.advance.mockImplementation((kind,change)=>kind==="lease"?Promise.reject(Error("uncertain write")):original(kind,change));
 await expect(f.recover()).rejects.toThrow("uncertain write");
 const report=await f.inspect();
 expect(report.latestRun.status).toBe("reconciled");
 expect(report.lease.leaseId).toBe(leaseId);
 f.advance.mockImplementation(original);
 expect((await f.recover()).status).toBe("reconciled");
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["runs","lease","lease"]);
});
const repo="SachinKainth/greater-london-markets-events-calendar";
function workerFixture({status="completed",latestAttempt=1,jobStatus="completed"}={}){
 const run={id:123,run_attempt:1,repository:{full_name:repo},head_repository:{full_name:repo},head_branch:"main",path:".github/workflows/source-monitoring.yml",event:"schedule",status,conclusion:"failure",head_sha:"a".repeat(40),updated_at:new Date(3000).toISOString()};
 const job={id:42,name:"monitor",run_id:123,run_attempt:1,status:jobStatus,conclusion:"failure",runner_id:5,started_at:new Date(0).toISOString(),completed_at:new Date(2000).toISOString()};
 const fetchImpl=jest.fn(async url=>{
  const path=new URL(url).pathname;
  const body=path.endsWith("/jobs")?{total_count:1,jobs:[job]}:path.endsWith("/attempts/1")?run:{...run,run_attempt:latestAttempt};
  return new Response(JSON.stringify(body),{status:200});
 });
 return {fetchImpl,verify:createMonitoringWorkerVerifier({token:"fixture",fetchImpl})};
}
test("verifies exact completed run attempt and its monitor job",async()=>{
 const f=workerFixture();
 expect(await f.verify({holder,leaseId,acquiredAt:now})).toMatchObject({holder,leaseId,jobId:42,conclusion:"failure"});
 expect(f.fetchImpl).toHaveBeenCalledTimes(3);
});
test.each([{status:"in_progress"},{jobStatus:"in_progress"},{latestAttempt:2}])("refuses unconfirmed or superseded worker %p",async options=>{
 const f=workerFixture(options);
 await expect(f.verify({holder,leaseId,acquiredAt:now})).rejects.toThrow(/unconfirmed|not confirmed terminal/);
});

function interruptedFixture(){
 const f=fixture(),sourceId="source:https://example.org",commit="a".repeat(40);
 let journal=appendMonitoringRunCheckpoint(newSharedMonitoringState("runs").journal,{type:"run-started",runId:holder,at:now,decisions:[{sourceId,dueAt:now,lastReservationAt:null,reason:"selected"}]});
 journal=appendMonitoringRunCheckpoint(journal,{type:"source-started",runId:holder,sourceId,at:now});
 f.states.runs.journal=appendMonitoringRunCheckpoint(journal,{type:"run-failed",runId:holder,sourceId,at:now+100,reason:"source-execution-unconfirmed"});
 f.states.requests.journal={revision:1,state:monitoringRequestState([{runId:holder,reservationId:holder+":0",sourceId,hostname:"example.org",kind:"source",at:now+50}])};
 const reader={mainHead:jest.fn(async()=>commit),snapshot:jest.fn(async commitSha=>({commitSha,files:[{path:"fixture.json",batch:{schemaVersion:1,year:2027,observations:[]}}]}))};
 const options={enabled:true,storage:{token:"fixture"},makeStore:f.makeStore,makeVerifier:f.makeVerifier,makeReader:()=>reader,clock:()=>2000};
 const approve=async()=>{
  const report=await inspectInterruptedMonitoringEvidence(options);
  return {exclusiveRecoveryConfirmed:true,snapshotDigest:report.snapshotDigest,inspectionDigest:report.evidenceDigest,evidenceDigest:"b".repeat(64),evidenceRef:"review/interrupt"};
 };
 return {...f,reader,options,approve,sourceId};
}
test("reviewed interrupted retrieval preserves request charge and does not fabricate outcomes",async()=>{
 const f=interruptedFixture(),approval=await f.approve();
 const previous=JSON.stringify(f.states.requests);
 expect(await recoverInterruptedMonitoringRun({...f.options,approval})).toMatchObject({status:"reconciled",runId:holder});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["runs","lease"]);
 expect(JSON.stringify(f.states.requests)).toBe(previous);
 const report=await f.inspect();
 expect(report.latestRun).toMatchObject({status:"reconciled",outcomeCount:0,chargedRequests:1,activeSource:f.sourceId});
});
test("rejects stale reviewed inspection even when journal digest is unchanged",async()=>{
 const f=interruptedFixture(),approval=await f.approve();
 f.reader.mainHead.mockResolvedValue("c".repeat(40));
 await expect(recoverInterruptedMonitoringRun({...f.options,approval})).rejects.toThrow("Reviewed evidence inspection is stale");
 expect(f.advance).not.toHaveBeenCalled();
});
test("refuses unconfirmed recorded evidence even with matching reviewed inspection",async()=>{
 const f=interruptedFixture();
 let journal=appendMonitoringRunCheckpoint(newSharedMonitoringState("runs").journal,{type:"run-started",runId:holder,at:now,decisions:[{sourceId:f.sourceId,dueAt:now,lastReservationAt:null,reason:"selected"}]});
 journal=appendMonitoringRunCheckpoint(journal,{type:"source-started",runId:holder,sourceId:f.sourceId,at:now});
 f.states.runs.journal=appendMonitoringRunCheckpoint(journal,{type:"source-finished",runId:holder,sourceId:f.sourceId,at:now+100,status:"recorded",observationId:"monitoring:"+"c".repeat(64),retrieval:"not-found",content:"not-assessed"});
 const approval=await f.approve();
 await expect(recoverInterruptedMonitoringRun({...f.options,approval})).rejects.toThrow("Interrupted evidence requires separate reconciliation");
 expect(f.advance).not.toHaveBeenCalled();
});
test("main change after run reconciliation retains the lease",async()=>{
 const f=interruptedFixture(),approval=await f.approve(),original=f.advance.getMockImplementation();
 f.advance.mockImplementation(async(kind,change)=>{
  const result=await original(kind,change);
  if(kind==="runs")f.reader.mainHead.mockResolvedValue("c".repeat(40));
  return result;
 });
 await expect(recoverInterruptedMonitoringRun({...f.options,approval})).rejects.toThrow("Evidence changed before lease reconciliation");
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["runs"]);
 expect((await f.inspect()).lease.leaseId).toBe(leaseId);
});

test("finished retrieval lease recovery preserves terminal run journal",async()=>{
 const f=interruptedFixture();
 let journal=appendMonitoringRunCheckpoint(newSharedMonitoringState("runs").journal,{type:"run-started",runId:holder,at:now,decisions:[]});
 f.states.runs.journal=appendMonitoringRunCheckpoint(journal,{type:"run-finished",runId:holder,at:now+100,recorded:0,skipped:0});
 f.states.requests=newSharedMonitoringState("requests");
 const before=JSON.stringify(f.states.runs),approval=await f.approve();
 expect(await recoverFinishedMonitoringLease({...f.options,approval})).toMatchObject({status:"reconciled",runId:holder});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["lease"]);
 expect(JSON.stringify(f.states.runs)).toBe(before);
 expect((await f.inspect()).latestRun.status).toBe("finished");
});
test("finished lease cannot be cleared with an unconfirmed recorded observation",async()=>{
 const f=interruptedFixture();
 let journal=appendMonitoringRunCheckpoint(newSharedMonitoringState("runs").journal,{type:"run-started",runId:holder,at:now,decisions:[{sourceId:f.sourceId,dueAt:now,lastReservationAt:null,reason:"selected"}]});
 journal=appendMonitoringRunCheckpoint(journal,{type:"source-started",runId:holder,sourceId:f.sourceId,at:now});
 journal=appendMonitoringRunCheckpoint(journal,{type:"source-finished",runId:holder,sourceId:f.sourceId,at:now+100,status:"recorded",observationId:"monitoring:"+"c".repeat(64),retrieval:"not-found",content:"not-assessed"});
 f.states.runs.journal=appendMonitoringRunCheckpoint(journal,{type:"run-finished",runId:holder,at:now+101,recorded:1,skipped:0});
 const approval=await f.approve();
 await expect(recoverFinishedMonitoringLease({...f.options,approval})).rejects.toThrow("Interrupted evidence requires separate reconciliation");
 expect(f.advance).not.toHaveBeenCalled();
});
function unstartedFixture(){
 const f=fixture();
 f.states.runs=newSharedMonitoringState("runs");
 const options={enabled:true,storage:{token:"fixture"},makeStore:f.makeStore,makeVerifier:f.makeVerifier,clock:()=>2000};
 const approve=async()=>({exclusiveRecoveryConfirmed:true,snapshotDigest:(await f.inspect()).snapshotDigest,evidenceDigest:"a".repeat(64),evidenceRef:"review/unstarted"});
 return {...f,options,approve};
}
test("unstarted lease recovery preserves earlier terminal run and never creates a run",async()=>{
 const f=unstartedFixture();
 let journal=appendMonitoringRunCheckpoint(f.states.runs.journal,{type:"run-started",runId:"github:122:1",at:100,decisions:[]});
 f.states.runs.journal=appendMonitoringRunCheckpoint(journal,{type:"run-finished",runId:"github:122:1",at:200,recorded:0,skipped:0});
 const before=JSON.stringify(f.states.runs);
 expect(await recoverUnstartedMonitoringLease({...f.options,approval:await f.approve()})).toMatchObject({status:"reconciled",runId:null});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["lease"]);
 expect(JSON.stringify(f.states.runs)).toBe(before);
});
test("unstarted lease cannot bypass a request reservation for its owner",async()=>{
 const f=unstartedFixture();
 f.states.requests.journal={revision:1,state:monitoringRequestState([{runId:holder,reservationId:holder+":0",sourceId:"source:https://example.org",hostname:"example.org",kind:"source",at:now}])};
 await expect(recoverUnstartedMonitoringLease({...f.options,approval:await f.approve()})).rejects.toThrow("associated or unresolved run history");
 expect(f.advance).not.toHaveBeenCalled();
});
test("unstarted lease cannot bypass an unresolved notification",async()=>{
 const f=unstartedFixture();
 const reviewId="monitoring-review:"+"a".repeat(64),at=new Date(now).toISOString();
 let journal=advanceMonitoringReviewState(f.states.reviews.journal,{type:"reserve",reviewId,at,value:"b".repeat(64)});
 f.states.reviews.journal=advanceMonitoringReviewState(journal,{type:"attempt",reviewId,at,value:null});
 await expect(recoverUnstartedMonitoringLease({...f.options,approval:await f.approve()})).rejects.toThrow("separate evidence or provider reconciliation");
 expect(f.advance).not.toHaveBeenCalled();
});
