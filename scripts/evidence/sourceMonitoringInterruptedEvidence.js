// Reconcile evidence identities for an interrupted run without inventing
// outcomes, refunding requests, publishing evidence or releasing a lease.
import {isDeepStrictEqual as equal} from "node:util";
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {validateMonitoringRequestState} from "./sourceMonitoringLedger.js";
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {reconstructMonitoringPending} from "./sourceMonitoringPendingAdapter.js";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
function index(snapshot,commit){
 need(sha(commit)&&snapshot?.commitSha===commit&&Array.isArray(snapshot.files),"Unconfirmed recovery evidence snapshot");
 deriveMonitoringReviewQueue(snapshot.files.map(f=>f.batch));
 return new Map(snapshot.files.flatMap(f=>f.batch.observations.map(o=>[o.id,{path:f.path,observation:o}])));
}

export async function inspectInterruptedMonitoringEvidence({enabled=false,storage,publication,makeStore=createSharedMonitoringStore,makeReader=createMonitoringPublicationReader}={}){
 if(enabled!==true)return {status:"disabled"};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const before=await inspect();
 need(before.lease&&before.latestRun?.runId===before.lease.holder&&["running","failed","reconciled","finished"].includes(before.latestRun.status),"No matching interrupted monitoring run");
 async function read(kind){
  const value=await makeStore({...storage,kind}).read();
  need(value.blobSha===before.snapshots[kind].blobSha&&value.state.journal.revision===before.snapshots[kind].revision,"Recovery journal changed");
  return value.state.journal;
 }
 const run=replayMonitoringRunJournal(await read("runs")).at(-1);
 const requests=validateMonitoringRequestState((await read("requests")).state).filter(r=>r.runId===run.runId);
 const pendingState=await read("pending"),pending=validateMonitoringPendingState(pendingState);
 const reader=makeReader(publication),main=await reader.mainHead();
 const canonical=index(await reader.snapshot(main),main);
 const staged=new Map();
 if(pending.length){
  const base=await reader.snapshot(pendingState.baseCommit);
  index(base,pendingState.baseCommit);
  const reconstructed=reconstructMonitoringPending(base,pendingState);
  deriveMonitoringReviewQueue(reconstructed.map(f=>f.batch));
  for(const record of pending){
   const published=canonical.get(record.observation.id);
   need(!published||equal(published,record),"Pending evidence conflicts with canonical observation");
   staged.set(record.observation.id,record);
  }
 }
 const outcomes=run.outcomes.map(o=>{
  if(o.status==="skipped")return {sourceId:o.sourceId,status:"skipped"};
  const published=canonical.get(o.observationId),buffered=staged.get(o.observationId);
  const record=(published??buffered)?.observation;
  const consultedAt=Date.parse(record?.monitoring?.consultedAt);
  const matches=record&&record.sourceId===o.sourceId&&record.monitoring?.retrieval===o.retrieval&&record.monitoring?.content===o.content&&consultedAt>=run.startedAt&&consultedAt<=o.at;
  return {sourceId:o.sourceId,observationId:o.observationId,status:matches?(published?"canonical":"pending"):"unconfirmed"};
 });
 const recorded=new Set(run.outcomes.filter(o=>o.status==="recorded").map(o=>o.observationId));
 const uncheckpointedPending=pending.filter(p=>!recorded.has(p.observation.id)).map(p=>({observationId:p.observation.id,sourceId:p.observation.sourceId,presentOnMain:canonical.has(p.observation.id)}));
 const unassociatedRequests=requests.filter(r=>!run.selected.includes(r.sourceId)||r.at<run.startedAt).map(r=>r.reservationId);
 // Uncheckpointed observations and charged requests remain evidence for
 // review, not a claim that a particular request succeeded or failed.
 need(await reader.mainHead()===main,"Main advanced during interrupted evidence inspection");
 const after=await inspect();
 need(after.snapshotDigest===before.snapshotDigest,"Recovery state changed during evidence inspection");
 const result={runId:run.runId,mainCommit:main,snapshotDigest:before.snapshotDigest,outcomes,activeSource:run.activeSource,chargedRequests:requests.map(r=>({reservationId:r.reservationId,sourceId:r.sourceId,kind:r.kind,at:r.at})),unassociatedRequests,uncheckpointedPending};
 return {status:"review-required",...result,evidenceDigest:createHash("sha256").update(JSON.stringify(result)).digest("hex"),recoveryAuthorized:false};
}
