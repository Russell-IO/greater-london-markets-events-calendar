// Coordinate durable publication transitions under the caller's confirmed
// distributed lease. Pending publication blocks further monitoring work.
import {replayMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function createMonitoringPublicationCoordinator({store,assertOwned,ensureBranch,submit,reconcile,clock=Date.now}={}){
 need(typeof store?.read==="function"&&typeof store.advance==="function"&&[assertOwned,ensureBranch,submit,reconcile,clock].every(f=>typeof f==="function"),"Invalid publication coordinator controls");
 async function read(){
  await assertOwned();
  const value=await store.read();
  const active=replayMonitoringPublicationJournal(value.state.journal).filter(e=>["prepared","submitted","held"].includes(e.status));
  need(active.length<=1,"Conflicting publication entries");
  await assertOwned();
  return {value,entry:active[0]??null};
 }
 async function advance(value,event){
  await assertOwned();
  const result=await store.advance({expectedBlobSha:value.blobSha,expectedRevision:value.state.journal.revision,event:{...event,at:clock()}});
  await assertOwned();
  return result;
 }
 async function recordPrepared(proof){
  const {value,entry}=await read();
  need(!entry,"Publication already pending");
  await advance(value,{type:"prepared",proposalDigest:proof.proposalDigest,baseCommit:proof.baseCommit,headCommit:proof.headCommit,observationIds:proof.observationIds});
  return true;
 }
 async function resume(){
  const {value,entry}=await read();
  if(!entry)return {status:"idle"};
  if(entry.status==="held")return {status:"held"};
  if(entry.status==="prepared"){
   const branch="ops/source-monitoring-evidence-"+entry.headCommit;
   await assertOwned();
   need(await ensureBranch(entry,branch)===true,"Prepared evidence branch unconfirmed");
   await assertOwned();
   const result=await submit({prepared:entry,branch});
   await assertOwned();
   need(result?.proposalDigest===entry.proposalDigest&&Number.isSafeInteger(result.prNumber)&&result.prNumber>0,"Submission identity unconfirmed");
   await advance(value,{type:"submitted",proposalDigest:entry.proposalDigest,prNumber:result.prNumber});
   return {status:"submitted",prNumber:result.prNumber};
  }
  await assertOwned();
  const result=await reconcile(entry);
  await assertOwned();
  if(result?.status==="pending")return {status:"pending",prNumber:entry.prNumber};
  need(result?.status==="published"&&result.proposalDigest===entry.proposalDigest&&JSON.stringify(result.observationIds)===JSON.stringify(entry.observationIds),"Publication confirmation mismatch");
  await advance(value,{type:"published",proposalDigest:entry.proposalDigest,mergeCommit:result.mergeCommit});
  return result;
 }
 return {recordPrepared,resume};
}
