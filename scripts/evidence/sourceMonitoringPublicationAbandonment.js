// Operator-reviewed abandonment of an exact closed or unsubmitted stale proposal.
// Never close a PR, delete its branch, erase pending evidence or release a lease.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {createMonitoringMergeInspector} from "./sourceMonitoringMergeInspector.js";
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {replayMonitoringPublicationJournal,advanceMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
import {reconstructMonitoringPending} from "./sourceMonitoringPendingAdapter.js";
import {planMonitoringPendingRebase} from "./sourceMonitoringPendingRebase.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const sorted=ids=>JSON.stringify([...ids].sort());

export async function inspectAbandonedMonitoringPublication(options={}){
 return inspectProposal(options,false);
}
export async function inspectLostMonitoringSubmission(options={}){
 return inspectProposal(options,true);
}
async function inspectProposal({enabled=false,storage,publication,makeStore=createSharedMonitoringStore,makeReader=createMonitoringPublicationReader,makeInspector=createMonitoringMergeInspector}={},lostSubmission){
 if(enabled!==true)return {status:"disabled"};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.lease&&before.pending.observationIds.length>0&&before.reasons.every(r=>["lease-held","run-unresolved","pending-observations","publication-unresolved"].includes(r)),"Abandoned publication requires separate reconciliation");
 async function read(kind){
  const value=await makeStore({...storage,kind}).read();
  need(value.blobSha===before.snapshots[kind].blobSha&&value.state.journal.revision===before.snapshots[kind].revision,"Abandoned publication journal changed");
  return value.state.journal;
 }
 const journal=await read("publication"),pending=await read("pending"),records=validateMonitoringPendingState(pending);
 const entry=replayMonitoringPublicationJournal(journal).at(-1);
 need(entry&&["prepared","submitted","held"].includes(entry.status)&&entry.baseCommit===pending.baseCommit&&sorted(entry.observationIds)===sorted(records.map(r=>r.observation.id)),"No matching abandoned proposal");
 const unsubmitted=entry.prNumber===undefined;
 need(unsubmitted?["prepared","held"].includes(entry.status):["submitted","held"].includes(entry.status)&&Number.isSafeInteger(entry.prNumber)&&entry.prNumber>0,"Invalid abandoned submission state");
 need(!lostSubmission||entry.status==="prepared"&&unsubmitted,"Lost submission requires a prepared proposal");
 const reader=makeReader(publication),{inspectAbandoned,inspectUnsubmitted,inspectExistingSubmission,isAncestor}=makeInspector(publication);
 const inspectPR=()=>lostSubmission?inspectExistingSubmission({headCommit:entry.headCommit}):unsubmitted?inspectUnsubmitted({headCommit:entry.headCommit}):inspectAbandoned({prNumber:entry.prNumber,headCommit:entry.headCommit});
 const closed=await inspectPR();
 if(lostSubmission){
  need(closed?.headCommit===entry.headCommit&&Number.isSafeInteger(closed.prNumber)&&closed.prNumber>0,"Lost submission PR identity mismatch");
 }else need(closed?.prNumber===(entry.prNumber??null)&&closed.headCommit===entry.headCommit&&(unsubmitted?closed.closedAt===null:typeof closed.closedAt==="string"),"Abandoned PR identity mismatch");
 const main=await reader.mainHead();
 need((lostSubmission||main!==entry.baseCommit)&&await isAncestor(entry.baseCommit,main)===true,"Abandoned proposal requires a confirmed newer main");
 const base=await reader.snapshot(entry.baseCommit),candidate=await reader.snapshot(entry.headCommit),current=await reader.snapshot(main);
 need(base.commitSha===entry.baseCommit&&candidate.commitSha===entry.headCommit&&current.commitSha===main,"Abandoned publication snapshot mismatch");
 const changedPaths=await reader.changedPaths(entry.baseCommit,entry.headCommit);
 const proof=verifyMonitoringEvidenceProposal({base,candidate,changedPaths});
 need(proof.proposalDigest===entry.proposalDigest&&sorted(proof.observationIds)===sorted(entry.observationIds),"Abandoned proposal proof mismatch");
 const buffered=verifyMonitoringEvidenceProposal({base,candidate:{commitSha:entry.headCommit,files:reconstructMonitoringPending(base,pending)},changedPaths});
 need(buffered.proposalDigest===proof.proposalDigest,"Abandoned proposal differs from pending evidence");
 if(lostSubmission){
  need(await reader.mainHead()===main&&hash(await inspectPR())===hash(closed),"Lost submission facts changed");
  need((await inspect()).snapshotDigest===before.snapshotDigest,"State changed during lost submission inspection");
  const facts={proposalDigest:entry.proposalDigest,proposalStatus:entry.status,prNumber:closed.prNumber,headCommit:entry.headCommit,baseCommit:entry.baseCommit,mainCommit:main,observationIds:entry.observationIds,submission:closed};
  return {status:"review-required",snapshotDigest:before.snapshotDigest,lease:before.lease,plan:{...facts,planDigest:hash(facts)},recoveryAuthorized:false};
 }
 // Test the ordinary rebase guards against a hypothetical reconciled journal.
 // This verifies no observation is already canonical and that the entire
 // buffer could still be appended. Nothing is mutated during inspection.
 let simulated=journal;
 const at=journal.events.at(-1).at;
 if(entry.status!=="held")simulated=advanceMonitoringPublicationJournal(simulated,{type:"held",at,proposalDigest:entry.proposalDigest,evidenceDigest:hash(closed)});
 simulated=advanceMonitoringPublicationJournal(simulated,{type:"reconciled",at,proposalDigest:entry.proposalDigest,evidenceDigest:hash(closed)});
 const rebase=planMonitoringPendingRebase({state:pending,previous:base,current,publicationJournal:simulated});
 need(await reader.mainHead()===main&&hash(await inspectPR())===hash(closed),"Abandoned proposal facts changed");
 need((await inspect()).snapshotDigest===before.snapshotDigest,"State changed during abandonment inspection");
 const facts={proposalDigest:entry.proposalDigest,proposalStatus:entry.status,prNumber:entry.prNumber??null,headCommit:entry.headCommit,baseCommit:entry.baseCommit,mainCommit:main,closedAt:closed.closedAt,observationIds:entry.observationIds,rebasePlanDigest:rebase.planDigest};
 return {status:"review-required",snapshotDigest:before.snapshotDigest,lease:before.lease,plan:{...facts,planDigest:hash(facts)},recoveryAuthorized:false};
}

// One journal transition per approval. If a hold is recorded, obtain a
// fresh inspection and separate approval before marking it reconciled.
export async function recoverAbandonedMonitoringPublication(options={}){
 return recoverProposal(options,false);
}
export async function recoverLostMonitoringSubmission(options={}){
 return recoverProposal(options,true);
}
async function recoverProposal({enabled=false,storage,publication,workerVerification,approval,clock=Date.now,makeStore=createSharedMonitoringStore,makeReader=createMonitoringPublicationReader,makeInspector=createMonitoringMergeInspector,makeVerifier=createMonitoringWorkerVerifier}={},lostSubmission){
 if(enabled!==true)return {status:"disabled"};
 need(approval&&Object.keys(approval).sort().join(",")==="evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,planDigest,snapshotDigest"&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.evidenceDigest)&&hex(approval.planDigest)&&hex(approval.snapshotDigest)&&typeof approval.evidenceRef==="string"&&approval.evidenceRef.trim()===approval.evidenceRef&&approval.evidenceRef.length>0&&approval.evidenceRef.length<=2048&&typeof clock==="function","Reviewed abandonment approval required");
 const inspect=()=>inspectProposal({enabled:true,storage,publication,makeStore,makeReader,makeInspector},lostSubmission);
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest&&before.plan.planDigest===approval.planDigest,"Reviewed abandonment is stale");
 const verify=makeVerifier(workerVerification),worker=await verify(before.lease);
 need(worker?.holder===before.lease.holder&&worker.leaseId===before.lease.leaseId,"Worker verification identity mismatch");
 const confirmed=await inspect();
 need(confirmed.snapshotDigest===before.snapshotDigest&&confirmed.plan.planDigest===before.plan.planDigest,"Abandoned publication state changed");
 const store=makeStore({...storage,kind:"publication"}),value=await store.read();
 const snapshot=await inspectMonitoringRecovery({enabled:true,storage,makeStore});
 need(snapshot.snapshotDigest===before.snapshotDigest&&value.blobSha===snapshot.snapshots.publication.blobSha&&value.state.journal.revision===snapshot.snapshots.publication.revision,"Abandoned publication CAS identity changed");
 need(hash(await verify(before.lease))===hash(worker),"Worker termination proof changed");
 const final=await inspect();
 need(final.snapshotDigest===before.snapshotDigest&&final.plan.planDigest===before.plan.planDigest,"Abandonment facts changed before write");
 const type=lostSubmission?"submitted":before.plan.proposalStatus==="held"?"reconciled":"held";
 const evidenceDigest=hash({approval,worker,plan:before.plan});
 const event={type,at:clock(),proposalDigest:before.plan.proposalDigest,...(lostSubmission?{prNumber:before.plan.prNumber,evidenceDigest}:{evidenceDigest})};
 const expected=advanceMonitoringPublicationJournal(value.state.journal,event);
 const saved=await store.advance({expectedBlobSha:value.blobSha,expectedRevision:value.state.journal.revision,event});
 need(hash(saved.state.journal)===hash(expected),"Abandonment checkpoint unconfirmed");
 return {status:type,proposalDigest:before.plan.proposalDigest,...(lostSubmission?{prNumber:before.plan.prNumber}:{}),evidenceDigest,leaseReleased:false};
}
