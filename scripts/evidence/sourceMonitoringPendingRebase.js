// Operator-reviewed recovery of an unstaged pending buffer on an older main.
// Never overwrite canonical history, drop observations or replace a proposal.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {createMonitoringMergeInspector} from "./sourceMonitoringMergeInspector.js";
import {advanceMonitoringPendingState,validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {reconstructMonitoringPending} from "./sourceMonitoringPendingAdapter.js";
import {replayMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");

export function planMonitoringPendingRebase({state,previous,current,publicationJournal}){
 const records=validateMonitoringPendingState(state);
 need(records.length&&previous?.commitSha===state.baseCommit&&sha(current?.commitSha)&&current.commitSha!==state.baseCommit,"No stale pending evidence base");
 const ids=records.map(r=>r.observation.id);
 const entries=replayMonitoringPublicationJournal(publicationJournal);
 need(!entries.some(e=>["prepared","submitted","held"].includes(e.status)||e.status==="published"&&e.observationIds.some(id=>ids.includes(id))),"Publication must be separately reconciled before rebase");
 const changedPaths=[...new Set(records.map(r=>r.path))].sort();
 const original=verifyMonitoringEvidenceProposal({base:previous,candidate:{commitSha:previous.commitSha,files:reconstructMonitoringPending(previous,state)},changedPaths});
 const event={type:"rebase",fromBaseCommit:state.baseCommit,toBaseCommit:current.commitSha,observationIds:ids,evidenceDigest:hash(state)};
 const rebased=advanceMonitoringPendingState(state,event);
 // Reapply exact records through the ordinary append and proposal guards.
 // Duplicate observations, missing anchors, changed chains and editorial
 // rewrites fail validation. No special conflict-resolution shortcuts.
 const candidate={commitSha:current.commitSha,files:reconstructMonitoringPending(current,rebased)};
 const proof=verifyMonitoringEvidenceProposal({base:current,candidate,changedPaths});
 need(JSON.stringify([...proof.observationIds].sort())===JSON.stringify([...ids].sort()),"Rebase observation identity mismatch");
 const facts={fromBaseCommit:state.baseCommit,toBaseCommit:current.commitSha,observationIds:ids,recordsDigest:hash(records),priorProposalDigest:original.proposalDigest,rebasedProposalDigest:proof.proposalDigest};
 return {...facts,planDigest:hash(facts)};
}

export async function inspectMonitoringPendingRebase({enabled=false,storage,publication,makeStore=createSharedMonitoringStore,makeReader=createMonitoringPublicationReader,makeInspector=createMonitoringMergeInspector}={}){
 if(enabled!==true)return {status:"disabled"};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.lease&&before.reasons.every(r=>["lease-held","pending-observations","run-unresolved"].includes(r)),"Pending rebase requires separate reconciliation");
 async function read(kind){
  const value=await makeStore({...storage,kind}).read();
  need(value.blobSha===before.snapshots[kind].blobSha&&value.state.journal.revision===before.snapshots[kind].revision,"Pending rebase journal changed");
  return value.state.journal;
 }
 const state=await read("pending"),publicationJournal=await read("publication");
 const reader=makeReader(publication),{isAncestor}=makeInspector(publication);
 const main=await reader.mainHead();
 need(sha(state.baseCommit)&&sha(main)&&main!==state.baseCommit&&await isAncestor(state.baseCommit,main)===true,"Pending base is not a confirmed ancestor of current main");
 const plan=planMonitoringPendingRebase({state,previous:await reader.snapshot(state.baseCommit),current:await reader.snapshot(main),publicationJournal});
 need(plan.toBaseCommit===main&&await reader.mainHead()===main,"Main advanced during pending rebase inspection");
 need((await inspect()).snapshotDigest===before.snapshotDigest,"State changed during pending rebase inspection");
 return {status:"review-required",snapshotDigest:before.snapshotDigest,lease:before.lease,plan,recoveryAuthorized:false};
}

export async function recoverMonitoringPendingBase({enabled=false,storage,publication,workerVerification,approval,makeStore=createSharedMonitoringStore,makeReader=createMonitoringPublicationReader,makeInspector=createMonitoringMergeInspector,makeVerifier=createMonitoringWorkerVerifier}={}){
 if(enabled!==true)return {status:"disabled"};
 need(approval&&Object.keys(approval).sort().join(",")==="evidenceDigest,evidenceRef,exclusiveRecoveryConfirmed,planDigest,snapshotDigest"&&approval.exclusiveRecoveryConfirmed===true&&hex(approval.snapshotDigest)&&hex(approval.planDigest)&&hex(approval.evidenceDigest)&&typeof approval.evidenceRef==="string"&&approval.evidenceRef.trim()===approval.evidenceRef&&approval.evidenceRef.length>0&&approval.evidenceRef.length<=2048,"Reviewed pending rebase approval required");
 const inspect=()=>inspectMonitoringPendingRebase({enabled:true,storage,publication,makeStore,makeReader,makeInspector});
 const before=await inspect();
 need(before.snapshotDigest===approval.snapshotDigest&&before.plan.planDigest===approval.planDigest,"Reviewed pending rebase is stale");
 const verify=makeVerifier(workerVerification),worker=await verify(before.lease);
 need(worker?.holder===before.lease.holder&&worker.leaseId===before.lease.leaseId,"Worker verification identity mismatch");
 const confirmed=await inspect();
 need(confirmed.snapshotDigest===before.snapshotDigest&&confirmed.plan.planDigest===before.plan.planDigest,"Pending rebase state changed");
 const store=makeStore({...storage,kind:"pending"}),value=await store.read();
 const snapshot=await inspectMonitoringRecovery({enabled:true,storage,makeStore});
 need(snapshot.snapshotDigest===before.snapshotDigest&&value.blobSha===snapshot.snapshots.pending.blobSha&&value.state.journal.revision===snapshot.snapshots.pending.revision,"Pending rebase CAS identity changed");
 need(JSON.stringify(await verify(before.lease))===JSON.stringify(worker),"Worker termination proof changed");
 need(await makeReader(publication).mainHead()===before.plan.toBaseCommit,"Main advanced before pending rebase");
 need((await inspectMonitoringRecovery({enabled:true,storage,makeStore})).snapshotDigest===before.snapshotDigest,"Pending rebase state changed before write");
 const {fromBaseCommit,toBaseCommit,observationIds,recordsDigest}=before.plan;
 const evidenceDigest=hash({approval,worker,plan:before.plan});
 const saved=await store.advance({expectedBlobSha:value.blobSha,expectedRevision:value.state.journal.revision,event:{type:"rebase",fromBaseCommit,toBaseCommit,observationIds,evidenceDigest}});
 need(saved.state.journal.revision===value.state.journal.revision+1&&saved.state.journal.baseCommit===toBaseCommit&&hash(validateMonitoringPendingState(saved.state.journal))===recordsDigest,"Pending rebase readback mismatch");
 return {status:"rebased",fromBaseCommit,toBaseCommit,observationIds,evidenceDigest,leaseReleased:false};
}
