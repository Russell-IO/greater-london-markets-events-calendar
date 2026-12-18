// Operator-only recovery. Preserve request charges and observation history.
// The reviewed evidence path extends the same run/lease reconciliation core;
// notification and publication holds still require separate reconciliation.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {inspectInterruptedMonitoringEvidence} from "./sourceMonitoringInterruptedEvidence.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {replayMonitoringLeaseState} from "./sourceMonitoringLeaseState.js";
import {validateMonitoringRequestState} from "./sourceMonitoringLedger.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const ref=v=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=2048;
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function recoverPreRetrievalMonitoringRun(options={}){
 return recover(options,"pre-retrieval");
}
export async function recoverInterruptedMonitoringRun(options={}){
 return recover(options,"interrupted");
}
// A completed run must be preserved as finished, not rewritten as interrupted.
export async function recoverFinishedMonitoringLease(options={}){
 return recover(options,"finished");
}
// A publication-only or pre-start worker may leave a lease without a run.
export async function recoverUnstartedMonitoringLease(options={}){
 return recover(options,"unstarted");
}
async function recover({enabled=false,storage,workerVerification,publication,approval,clock=Date.now,makeStore=createSharedMonitoringStore,makeVerifier=createMonitoringWorkerVerifier,makeReader}={},mode){
 const withEvidence=mode==="interrupted"||mode==="finished";
 const terminal=mode==="finished"||mode==="unstarted";

 if(enabled!==true)return {status:"disabled"};
 // The operator must retain independently reviewed reconciliation evidence,
 // disable scheduled/manual activation and exclude other operators/workers
 // throughout this procedure. An input flag alone never proves shutdown.
 need(approval&&Object.keys(approval).sort().join(",")===(withEvidence?"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,inspectionDigest,snapshotDigest":"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,snapshotDigest")&&(!withEvidence||hex(approval.inspectionDigest))&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.snapshotDigest)&&hex(approval.evidenceDigest)&&ref(approval.evidenceRef)&&typeof clock==="function","Reviewed monitoring recovery approval required");
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest,"Reviewed recovery snapshot is stale");
 const {lease,latestRun}=before;
 const permitted=terminal?["lease-held"]:withEvidence?["lease-held","run-unresolved","pending-observations"]:["lease-held","run-unresolved"];
 need(lease&&before.reasons.every(r=>permitted.includes(r)),"Recovery requires separate evidence or provider reconciliation");
 const verifyUnstarted=async report=>{
  const read=async kind=>{
   const value=await makeStore({...storage,kind}).read();
   need(value.blobSha===report.snapshots[kind].blobSha&&value.state.journal.revision===report.snapshots[kind].revision,"Unstarted lease journal changed");
   return value.state.journal;
  };
  const history=replayMonitoringRunJournal(await read("runs"));
  const requests=validateMonitoringRequestState((await read("requests")).state);
  need(!history.some(r=>r.runId===lease.holder)&&!requests.some(r=>r.runId===lease.holder)&&(!history.length||["finished","reconciled"].includes(history.at(-1).status)&&history.at(-1).updatedAt<=lease.acquiredAt),"Unstarted lease has associated or unresolved run history");
 };
 if(mode==="unstarted"){
  await verifyUnstarted(before);
 }else if(mode==="finished"){
  need(latestRun?.runId===lease.holder&&latestRun.status==="finished"&&latestRun.startedAt>=lease.acquiredAt,"Finished lease does not match a terminal run");
 }else{
  need(latestRun?.runId===lease.holder&&["running","failed","reconciled"].includes(latestRun.status)&&(withEvidence||latestRun.status!=="failed"&&latestRun.activeSource===null&&latestRun.outcomeCount===0&&latestRun.chargedRequests===0),"Recovery requires separate evidence or provider reconciliation");
 }
 const inspectEvidence=()=>inspectInterruptedMonitoringEvidence({enabled:true,storage,publication,makeStore,makeReader});
 let evidence=null;
 if(withEvidence){
  evidence=await inspectEvidence();
  need(evidence.snapshotDigest===before.snapshotDigest&&evidence.evidenceDigest===approval.inspectionDigest&&evidence.runId===latestRun.runId,"Reviewed evidence inspection is stale");
  need(evidence.outcomes.every(o=>mode==="finished"?["canonical","skipped"].includes(o.status):o.status!=="unconfirmed")&&evidence.unassociatedRequests.length===0,"Interrupted evidence requires separate reconciliation");
  // Do not release a lease into a buffer that the publication gate cannot
  // stage against current main. A stale base needs a separately reviewed rebase.
  need(!before.pending.observationIds.length||before.pending.baseCommit===evidence.mainCommit,"Pending evidence base requires separate reconciliation");
 }
 const stableEvidence=report=>{
  const facts={...report};
  delete facts.snapshotDigest;delete facts.evidenceDigest;
  return hash(facts);
 };
 const verify=makeVerifier(workerVerification);
 const worker=await verify(lease);
 need(worker?.holder===lease.holder&&worker.leaseId===lease.leaseId,"Worker verification identity mismatch");
 const confirmed=await inspect();
 need(confirmed.snapshotDigest===before.snapshotDigest,"Monitoring state changed after worker verification");
 const evidenceDigest=hash({approval,worker,...(withEvidence?{inspection:evidence}: {})});
 let runIdentity=before.snapshots.runs;
 if(!terminal&&["running","failed"].includes(latestRun.status)){
  const runs=makeStore({...storage,kind:"runs"});
  const saved=await runs.advance({expectedBlobSha:runIdentity.blobSha,expectedRevision:runIdentity.revision,event:{type:"run-reconciled",runId:latestRun.runId,at:clock(),evidenceDigest}});
  const run=replayMonitoringRunJournal(saved.state.journal).at(-1);
  need(run?.runId===latestRun.runId&&run.status==="reconciled"&&run.reconciliationDigest===evidenceDigest&&saved.state.journal.revision===runIdentity.revision+1,"Run reconciliation not confirmed");
  runIdentity={blobSha:saved.blobSha,revision:saved.state.journal.revision};
 }
 // If the run write succeeded and lease release failed, the lease remains
 // held. A new operator review of the new snapshot is required to resume.
 const after=await inspect();
 need(JSON.stringify(after.snapshots)===JSON.stringify({...before.snapshots,runs:runIdentity})&&(mode==="unstarted"||after.latestRun?.status===(mode==="finished"?"finished":"reconciled"))&&after.reasons.includes("lease-held")&&after.reasons.every(r=>r!=="run-unresolved"&&permitted.includes(r)),"Recovery state changed before lease reconciliation");
 const rechecked=await verify(lease);
 need(JSON.stringify(rechecked)===JSON.stringify(worker),"Worker termination proof changed");
 const final=await inspect();
 need(final.snapshotDigest===after.snapshotDigest,"Recovery state changed after final worker verification");
 if(withEvidence){
  const finalEvidence=await inspectEvidence();
  need(finalEvidence.snapshotDigest===final.snapshotDigest&&stableEvidence(finalEvidence)===stableEvidence(evidence),"Evidence changed before lease reconciliation");
 }
 if(mode==="unstarted"){
  await verifyUnstarted(final);
  need((await inspect()).snapshotDigest===final.snapshotDigest,"Unstarted lease state changed before reconciliation");
 }
 const leases=makeStore({...storage,kind:"lease"});
 const saved=await leases.advance({expectedBlobSha:after.snapshots.lease.blobSha,expectedRevision:after.snapshots.lease.revision,event:{type:"reconcile",holder:lease.holder,leaseId:lease.leaseId,at:clock(),evidenceDigest}});
 need(saved.state.journal.revision===after.snapshots.lease.revision+1&&replayMonitoringLeaseState(saved.state.journal)===null,"Lease reconciliation not confirmed");
 return {status:"reconciled",runId:mode==="unstarted"?null:latestRun.runId,evidenceDigest};
}
