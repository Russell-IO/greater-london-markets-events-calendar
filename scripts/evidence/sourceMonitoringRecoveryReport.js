// Read-only operational reconciliation inventory. No automatic takeover,
// lease release, journal mutation, provider retry or publication decision.
import {createHash} from "node:crypto";
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {replayMonitoringLeaseState} from "./sourceMonitoringLeaseState.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {replayMonitoringReviewState} from "./sourceMonitoringReviewState.js";
import {replayMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {validateMonitoringRequestState} from "./sourceMonitoringLedger.js";
import {validateMonitoringProviderState} from "./sourceMonitoringProviderJournal.js";

const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function inspectMonitoringRecovery({enabled=false,storage,makeStore=createSharedMonitoringStore}={}){
 if(enabled!==true)return {status:"disabled"};
 need(storage&&typeof makeStore==="function","Missing recovery inspection controls");
 const stores=Object.fromEntries(kinds.map(kind=>[kind,makeStore({...storage,kind})]));
 async function collect(){
  const result={};
  for(const kind of kinds){
   const value=await stores[kind].read();
   need(value?.state?.kind===kind&&sha(value.blobSha)&&Number.isSafeInteger(value.state.journal?.revision)&&value.state.journal.revision>=0,"Invalid recovery snapshot");
   result[kind]=value;
  }
  return result;
 }
 const first=await collect(),second=await collect();
 const identity=values=>Object.fromEntries(kinds.map(kind=>[kind,{blobSha:values[kind].blobSha,revision:values[kind].state.journal.revision}]));
 const snapshots=identity(second);
 // This detects observed movement, not a transactional cross-document
 // snapshot or proof that a worker is quiescent.
 need(JSON.stringify(identity(first))===JSON.stringify(snapshots),"Monitoring recovery snapshot changed during inspection");
 const journal=kind=>second[kind].state.journal;
 const lease=replayMonitoringLeaseState(journal("lease"));
 const latestRun=replayMonitoringRunJournal(journal("runs")).at(-1)??null;
 const pending=validateMonitoringPendingState(journal("pending"));
 const publication=replayMonitoringPublicationJournal(journal("publication")).at(-1)??null;
 const requests=validateMonitoringRequestState(journal("requests").state);
 const reviews=replayMonitoringReviewState(journal("reviews"));
 const providers=validateMonitoringProviderState(journal("provider").state);
 const reviewByKey=new Map(reviews.map(r=>[r.key,r]));
 const providerByKey=new Map(providers.map(p=>[p.key,p]));
 const ambiguousReviews=reviews.filter(r=>["sending","uncertain"].includes(r.delivery)).map(r=>({reviewId:r.reviewId,delivery:r.delivery,attempts:r.attempts,providerReceiptPresent:providerByKey.get(r.key)?.providerId!==undefined}));
 const orphanProviders=providers.filter(p=>!reviewByKey.has(p.key)).map(p=>p.key);
 const receiptReviewMismatch=providers.filter(p=>p.providerId!==undefined&&reviewByKey.has(p.key)&&reviewByKey.get(p.key).delivery!=="accepted").map(p=>reviewByKey.get(p.key).reviewId);
 const acceptedWithoutReceipt=reviews.filter(r=>r.delivery==="accepted"&&providerByKey.get(r.key)?.providerId===undefined).map(r=>r.reviewId);
 const reasons=[];
 if(lease)reasons.push("lease-held");
 if(latestRun&&["running","failed"].includes(latestRun.status))reasons.push("run-unresolved");
 if(pending.length)reasons.push("pending-observations");
 if(publication&&["prepared","submitted","held"].includes(publication.status))reasons.push("publication-unresolved");
 if(ambiguousReviews.length)reasons.push("notification-uncertain");
 if(orphanProviders.length||receiptReviewMismatch.length||acceptedWithoutReceipt.length)reasons.push("provider-review-reconciliation");
 // No raw observation contents, message text, fingerprints, email addresses
 // or tokens appear in the operator report.
 return {
  status:reasons.length?"review-required":"no-observed-blocker",
  reasons,snapshots,snapshotDigest:digest(snapshots),
  lease,
  latestRun:latestRun?{runId:latestRun.runId,status:latestRun.status,startedAt:latestRun.startedAt,updatedAt:latestRun.updatedAt,activeSource:latestRun.activeSource,outcomeCount:latestRun.outcomes.length,chargedRequests:requests.filter(r=>r.runId===latestRun.runId).length}:null,
  pending:{baseCommit:journal("pending").baseCommit,observationIds:pending.map(r=>r.observation.id)},
  publication:publication?{status:publication.status,proposalDigest:publication.proposalDigest,baseCommit:publication.baseCommit,headCommit:publication.headCommit,prNumber:publication.prNumber??null,mergeCommit:publication.mergeCommit??null}:null,
  notifications:{ambiguousReviews,orphanProviders,receiptReviewMismatch,acceptedWithoutReceipt},
  counts:{requests:requests.length,reviews:reviews.length,providerRecords:providers.length},
  recoveryAuthorized:false
 };
}
