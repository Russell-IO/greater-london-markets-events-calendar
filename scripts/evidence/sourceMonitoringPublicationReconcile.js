// Reconcile only independently verified protected publication facts.
// The reader and merge inspector must be trusted GitHub adapters.
import {confirmMonitoringEvidencePublication,verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export async function reconcileMonitoringPublication({pending,reader,inspectMerge,isAncestor}){
 need(pending?.status==="submitted"&&Number.isSafeInteger(pending.prNumber)&&pending.prNumber>0&&typeof inspectMerge==="function"&&typeof isAncestor==="function","Invalid pending publication");
 const merge=await inspectMerge(pending.prNumber);
 if(merge?.state==="open"&&merge.merged===false)return {status:"pending"};
 need(merge?.merged===true,"Publication requires reviewed recovery");
 const base=await reader.snapshot(pending.baseCommit),candidate=await reader.snapshot(pending.headCommit);
 const changedPaths=await reader.changedPaths(pending.baseCommit,pending.headCommit);
 const proof=verifyMonitoringEvidenceProposal({base,candidate,changedPaths});
 need(proof.proposalDigest===pending.proposalDigest&&JSON.stringify(proof.observationIds)===JSON.stringify(pending.observationIds),"Pending publication proof mismatch");
 const merged=await reader.snapshot(merge.mergeCommit);
 const mergePaths=await reader.changedPaths(pending.baseCommit,merge.mergeCommit);
 need(JSON.stringify([...mergePaths].sort())===JSON.stringify([...changedPaths].sort()),"Unexpected merged paths");
 const result=confirmMonitoringEvidencePublication({base,candidate,changedPaths,proof,merged,merge});
 const main=await reader.mainHead();
 need(await isAncestor(merge.mergeCommit,main)===true,"Publication not on current main");
 const current=await reader.snapshot(main);
 deriveMonitoringReviewQueue(current.files.map(f=>f.batch));
 const records=new Map();
 for(const file of current.files)for(const observation of file.batch.observations){
  need(!records.has(observation.id),"Duplicate current observation");
  records.set(observation.id,observation);
 }
 for(const file of merged.files)for(const observation of file.batch.observations){
  if(proof.observationIds.includes(observation.id))need(JSON.stringify(records.get(observation.id))===JSON.stringify(observation),"Published observation missing or changed");
 }
 need(await reader.mainHead()===main,"Main advanced during publication reconciliation");
 return result;
}
