/** @jest-environment node */
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {appendMonitoringRunCheckpoint} from "../scripts/evidence/sourceMonitoringRunJournal.js";
import {inspectMonitoringRecovery} from "../scripts/evidence/sourceMonitoringRecoveryReport.js";
import {recoverPreRetrievalMonitoringRun} from "../scripts/evidence/sourceMonitoringPreRetrievalRecovery.js";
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
 return {states,advance,makeStore,verify,recover,inspect};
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
