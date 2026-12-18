// Reconcile a durable provider acceptance without invoking the send endpoint.
// Only an operator-reviewed, held and independently stopped worker may be
// recovered here. Lease release and missing receipts are separate decisions.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {validateMonitoringNotificationReservations} from "./sourceMonitoringNotifications.js";
import {monitoringResendRequest} from "./sourceMonitoringResend.js";
import {createMonitoringResendReceiptReader} from "./sourceMonitoringResendReceiptReader.js";
import {validateMonitoringProviderState} from "./sourceMonitoringProviderJournal.js";
import {replayMonitoringReviewState} from "./sourceMonitoringReviewState.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function reconcileConfirmedMonitoringReceipt(options={}){
 return reconcile(options,false);
}
// Missing receipts require independently reviewed positive provider evidence.
// Persist the receipt first; a partial write is recoverable by the existing path.
export async function reconcileMissingMonitoringReceipt(options={}){
 return reconcile(options,true);
}
async function reconcile({enabled=false,storage,workerVerification,publication,email,providerLookup,approval,clock=Date.now,makeStore=createSharedMonitoringStore,makeVerifier=createMonitoringWorkerVerifier,makeReader=createMonitoringPublicationReader,makeReceiptReader=createMonitoringResendReceiptReader}={},missing){
 if(enabled!==true)return {status:"disabled"};
 need(approval&&Object.keys(approval).sort().join(",")===(missing?"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,mainCommit,providerId,reviewId,snapshotDigest":"evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,mainCommit,reviewId,snapshotDigest")&&(!missing||typeof approval.providerId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(approval.providerId))&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.evidenceDigest)&&hex(approval.snapshotDigest)&&sha(approval.mainCommit)&&typeof approval.reviewId==="string"&&/^monitoring-review:[a-f0-9]{64}$/.test(approval.reviewId)&&typeof approval.evidenceRef==="string"&&approval.evidenceRef.trim()===approval.evidenceRef&&approval.evidenceRef.length>0&&approval.evidenceRef.length<=2048&&typeof clock==="function","Reviewed receipt recovery approval required");
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest,"Reviewed receipt recovery snapshot is stale");
 need(before.lease&&before.notifications.ambiguousReviews.some(r=>r.reviewId===approval.reviewId&&r.providerReceiptPresent!==missing),missing?"Held lease and missing ambiguous receipt required":"Held lease and durable ambiguous receipt required");
 const verify=makeVerifier(workerVerification),worker=await verify(before.lease);
 need(worker?.holder===before.lease.holder&&worker.leaseId===before.lease.leaseId,"Worker verification identity mismatch");
 const reviews=makeStore({...storage,kind:"reviews"}),providers=makeStore({...storage,kind:"provider"});
 async function pinned(store,kind){
  const value=await store.read();
  need(value.blobSha===before.snapshots[kind].blobSha&&value.state.journal.revision===before.snapshots[kind].revision,"Receipt recovery journal changed");
  return value.state.journal;
 }
 const state=await pinned(reviews,"reviews"),records=validateMonitoringProviderState((await pinned(providers,"provider")).state);
 const reader=makeReader(publication);
 need(await reader.mainHead()===approval.mainCommit,"Reviewed receipt evidence main is stale");
 const snapshot=await reader.snapshot(approval.mainCommit);
 need(snapshot.commitSha===approval.mainCommit&&Array.isArray(snapshot.files),"Unconfirmed receipt evidence snapshot");
 const {entries,payloads}=validateMonitoringNotificationReservations(snapshot.files.map(f=>f.batch),state);
 const entry=entries.find(r=>r.reviewId===approval.reviewId);
 need(entry&&["sending","uncertain"].includes(entry.delivery),"Notification not eligible for reconciliation");
 const record=records.find(r=>r.key===entry.key);
 need(record&&(missing?record.providerId===undefined:record.providerId!==undefined),"Provider reservation or receipt missing or conflicting");
 const attempt=state.events.find(e=>e.reviewId===entry.reviewId&&e.type==="attempt");
 need(attempt&&record.firstAttemptAt>=Date.parse(attempt.at),"Provider receipt predates notification attempt");
 const request=monitoringResendRequest({...email,...payloads.get(entry.reviewId),payloadDigest:entry.payloadDigest});
 need(request.fingerprint===record.fingerprint,"Provider receipt request fingerprint mismatch");
 let proof=null;
 if(missing){
  need(!records.some(r=>r.providerId===approval.providerId),"Provider receipt already assigned");
  const latestAt=Date.parse(worker.completedAt);
  const lookup=makeReceiptReader(providerLookup);
  proof=await lookup({providerId:approval.providerId,body:request.body,firstAttemptAt:record.firstAttemptAt,latestAt});
  need(proof?.providerId===approval.providerId&&hex(proof.payloadProof),"Provider acceptance proof unconfirmed");
 }
 const evidenceDigest=hash({approval,worker,providerId:missing?approval.providerId:record.providerId,payloadDigest:entry.payloadDigest,...(missing?{proof}: {})});
 const rechecked=await verify(before.lease);
 need(JSON.stringify(rechecked)===JSON.stringify(worker),"Worker termination proof changed");
 need(await reader.mainHead()===approval.mainCommit,"Main advanced before receipt reconciliation");
 const final=await inspect();
 need(final.snapshotDigest===before.snapshotDigest,"Receipt recovery state changed");
 const now=clock();
 need(Number.isSafeInteger(now)&&now>=record.firstAttemptAt&&now>=Date.parse(state.events.at(-1).at)&&now<=8640000000000000,"Invalid receipt reconciliation clock");
 if(missing){
  const input={...record,providerId:approval.providerId};
  const saved=await providers.advance({expectedBlobSha:before.snapshots.provider.blobSha,expectedRevision:before.snapshots.provider.revision,event:{type:"accept",input}});
  need(saved.state.journal.revision===before.snapshots.provider.revision+1&&validateMonitoringProviderState(saved.state.journal.state).some(r=>r.key===input.key&&r.providerId===input.providerId&&r.fingerprint===input.fingerprint&&r.firstAttemptAt===input.firstAttemptAt),"Provider receipt recovery not confirmed");
  const after=await inspect();
  need(JSON.stringify(after.snapshots)===JSON.stringify({...before.snapshots,provider:{blobSha:saved.blobSha,revision:saved.state.journal.revision}}),"State changed after receipt recovery");
  need(JSON.stringify(await verify(before.lease))===JSON.stringify(worker)&&await reader.mainHead()===approval.mainCommit,"Receipt recovery verification changed");
  need((await inspect()).snapshotDigest===after.snapshotDigest,"Receipt recovery state changed before review checkpoint");
 }
 const event={reviewId:entry.reviewId,type:"reconcile-accepted",value:evidenceDigest,at:new Date(now).toISOString()};
 const saved=await reviews.advance({expectedBlobSha:before.snapshots.reviews.blobSha,expectedRevision:state.revision,event});
 const next=saved.state.journal;
 need(next.revision===state.revision+1&&hash(next.events.slice(0,-1))===hash(state.events)&&hash(next.events.at(-1))===hash(event)&&replayMonitoringReviewState(next).find(r=>r.reviewId===entry.reviewId)?.delivery==="accepted","Receipt reconciliation not confirmed");
 return {status:"reconciled",reviewId:entry.reviewId,evidenceDigest,leaseReleased:false};
}
