// Narrow operator-only recovery: an interrupted run with no source intent,
// charged request or outcome. Preserve every journal and refuse all cases
// requiring external evidence/provider/publication reconciliation.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {replayMonitoringLeaseState} from "./sourceMonitoringLeaseState.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const ref=v=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=2048;
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function recoverPreRetrievalMonitoringRun({enabled=false,storage,workerVerification,approval,clock=Date.now,makeStore=createSharedMonitoringStore,makeVerifier=createMonitoringWorkerVerifier}={}){
 if(enabled!==true)return {status:"disabled"};
 // The operator must retain independently reviewed reconciliation evidence,
 // disable scheduled/manual activation and exclude other operators/workers
 // throughout this procedure. An input flag alone never proves shutdown.
 need(approval&&Object.keys(approval).sort().join(",")==="evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,snapshotDigest"&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.snapshotDigest)&&hex(approval.evidenceDigest)&&ref(approval.evidenceRef)&&typeof clock==="function","Reviewed monitoring recovery approval required");
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest,"Reviewed recovery snapshot is stale");
 const {lease,latestRun}=before;
 need(lease&&latestRun?.runId===lease.holder&&["running","reconciled"].includes(latestRun.status)&&latestRun.activeSource===null&&latestRun.outcomeCount===0&&latestRun.chargedRequests===0&&before.reasons.every(r=>["lease-held","run-unresolved"].includes(r)),"Recovery requires separate evidence or provider reconciliation");
 const verify=makeVerifier(workerVerification);
 const worker=await verify(lease);
 need(worker?.holder===lease.holder&&worker.leaseId===lease.leaseId,"Worker verification identity mismatch");
 const confirmed=await inspect();
 need(confirmed.snapshotDigest===before.snapshotDigest,"Monitoring state changed after worker verification");
 const evidenceDigest=hash({approval,worker});
 let runIdentity=before.snapshots.runs;
 if(latestRun.status==="running"){
  const runs=makeStore({...storage,kind:"runs"});
  const saved=await runs.advance({expectedBlobSha:runIdentity.blobSha,expectedRevision:runIdentity.revision,event:{type:"run-reconciled",runId:latestRun.runId,at:clock(),evidenceDigest}});
  const run=replayMonitoringRunJournal(saved.state.journal).at(-1);
  need(run?.runId===latestRun.runId&&run.status==="reconciled"&&run.reconciliationDigest===evidenceDigest&&saved.state.journal.revision===runIdentity.revision+1,"Run reconciliation not confirmed");
  runIdentity={blobSha:saved.blobSha,revision:saved.state.journal.revision};
 }
 // If the run write succeeded and lease release failed, the lease remains
 // held. A new operator review of the new snapshot is required to resume.
 const after=await inspect();
 need(JSON.stringify(after.snapshots)===JSON.stringify({...before.snapshots,runs:runIdentity})&&after.latestRun?.status==="reconciled"&&after.reasons.length===1&&after.reasons[0]==="lease-held","Recovery state changed before lease reconciliation");
 const rechecked=await verify(lease);
 need(JSON.stringify(rechecked)===JSON.stringify(worker),"Worker termination proof changed");
 const final=await inspect();
 need(final.snapshotDigest===after.snapshotDigest,"Recovery state changed after final worker verification");
 const leases=makeStore({...storage,kind:"lease"});
 const saved=await leases.advance({expectedBlobSha:after.snapshots.lease.blobSha,expectedRevision:after.snapshots.lease.revision,event:{type:"reconcile",holder:lease.holder,leaseId:lease.leaseId,at:clock(),evidenceDigest}});
 need(saved.state.journal.revision===after.snapshots.lease.revision+1&&replayMonitoringLeaseState(saved.state.journal)===null,"Lease reconciliation not confirmed");
 return {status:"reconciled",runId:latestRun.runId,evidenceDigest};
}
