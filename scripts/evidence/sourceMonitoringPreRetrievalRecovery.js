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
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const ref=v=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=2048;
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function recoverPreRetrievalMonitoringRun(options={}){
 return recover(options,false);
}
export async function recoverInterruptedMonitoringRun(options={}){
 return recover(options,true);
}
async function recover({enabled=false,storage,workerVerification,publication,approval,clock=Date.now,makeStore=createSharedMonitoringStore,makeVerifier=createMonitoringWorkerVerifier,makeReader}={},withEvidence){

 if(enabled!==true)return {status:"disabled"};
 // The operator must retain independently reviewed reconciliation evidence,
 // disable scheduled/manual activation and exclude other operators/workers
 // throughout this procedure. An input flag alone never proves shutdown.
 need(approval&&Object.keys(approval).sort().join(",")===(withEvidence?"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,inspectionDigest,snapshotDigest":"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,snapshotDigest")&&(!withEvidence||hex(approval.inspectionDigest))&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.snapshotDigest)&&hex(approval.evidenceDigest)&&ref(approval.evidenceRef)&&typeof clock==="function","Reviewed monitoring recovery approval required");
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest,"Reviewed recovery snapshot is stale");
 const {lease,latestRun}=before;
 const permitted=withEvidence?["lease-held","run-unresolved","pending-observations"]:["lease-held","run-unresolved"];
 need(lease&&latestRun?.runId===lease.holder&&["running","failed","reconciled"].includes(latestRun.status)&&before.reasons.every(r=>permitted.includes(r))&&(withEvidence||latestRun.status!=="failed"&&latestRun.activeSource===null&&latestRun.outcomeCount===0&&latestRun.chargedRequests===0),"Recovery requires separate evidence or provider reconciliation");
 const inspectEvidence=()=>inspectInterruptedMonitoringEvidence({enabled:true,storage,publication,makeStore,makeReader});
 let evidence=null;
 if(withEvidence){
  evidence=await inspectEvidence();
  need(evidence.snapshotDigest===before.snapshotDigest&&evidence.evidenceDigest===approval.inspectionDigest&&evidence.runId===latestRun.runId,"Reviewed evidence inspection is stale");
  need(evidence.outcomes.every(o=>o.status!=="unconfirmed")&&evidence.unassociatedRequests.length===0,"Interrupted evidence requires separate reconciliation");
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
 if(["running","failed"].includes(latestRun.status)){
  const runs=makeStore({...storage,kind:"runs"});
  const saved=await runs.advance({expectedBlobSha:runIdentity.blobSha,expectedRevision:runIdentity.revision,event:{type:"run-reconciled",runId:latestRun.runId,at:clock(),evidenceDigest}});
  const run=replayMonitoringRunJournal(saved.state.journal).at(-1);
  need(run?.runId===latestRun.runId&&run.status==="reconciled"&&run.reconciliationDigest===evidenceDigest&&saved.state.journal.revision===runIdentity.revision+1,"Run reconciliation not confirmed");
  runIdentity={blobSha:saved.blobSha,revision:saved.state.journal.revision};
 }
 // If the run write succeeded and lease release failed, the lease remains
 // held. A new operator review of the new snapshot is required to resume.
 const after=await inspect();
 need(JSON.stringify(after.snapshots)===JSON.stringify({...before.snapshots,runs:runIdentity})&&after.latestRun?.status==="reconciled"&&after.reasons.includes("lease-held")&&after.reasons.every(r=>r!=="run-unresolved"&&permitted.includes(r)),"Recovery state changed before lease reconciliation");
 const rechecked=await verify(lease);
 need(JSON.stringify(rechecked)===JSON.stringify(worker),"Worker termination proof changed");
 const final=await inspect();
 need(final.snapshotDigest===after.snapshotDigest,"Recovery state changed after final worker verification");
 if(withEvidence){
  const finalEvidence=await inspectEvidence();
  need(finalEvidence.snapshotDigest===final.snapshotDigest&&stableEvidence(finalEvidence)===stableEvidence(evidence),"Evidence changed before lease reconciliation");
 }
 const leases=makeStore({...storage,kind:"lease"});
 const saved=await leases.advance({expectedBlobSha:after.snapshots.lease.blobSha,expectedRevision:after.snapshots.lease.revision,event:{type:"reconcile",holder:lease.holder,leaseId:lease.leaseId,at:clock(),evidenceDigest}});
 need(saved.state.journal.revision===after.snapshots.lease.revision+1&&replayMonitoringLeaseState(saved.state.journal)===null,"Lease reconciliation not confirmed");
 return {status:"reconciled",runId:latestRun.runId,evidenceDigest};
}
