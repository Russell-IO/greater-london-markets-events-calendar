// Reconstruct pending evidence from immutable base plus operational records.
// No pending observation is treated as canonical or eligible for notification.
import {isDeepStrictEqual as equal} from "node:util";
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {validateMonitoringAppend} from "./sourceMonitoringAppendGuard.js";
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function reconstructMonitoringPending(base,state){
 const records=validateMonitoringPendingState(state);
 need(base&&Array.isArray(base.files)&&(!records.length||base.commitSha===state.baseCommit),"Pending base identity mismatch");
 const files=JSON.parse(JSON.stringify(base.files)).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 need(new Set(files.map(f=>f.path)).size===files.length,"Duplicate canonical paths");
 let batches=files.map(f=>f.batch);
 for(const record of records){
  const batchIndex=files.findIndex(f=>f.path===record.path);
  need(batchIndex>=0,"Pending evidence path missing");
  const observation=record.observation;
  const next=batches.map((b,i)=>i===batchIndex?{...b,observations:[...b.observations,observation]}:b);
  need(validateMonitoringAppend(batches,{expectedBatches:batches,batches:next,batchIndex,observation,changed:true,accessEvidence:observation.monitoring.accessEvidence??null}),"Invalid pending evidence append");
  batches=next;
 }
 return files.map((f,i)=>({...f,batch:batches[i]}));
}
export function createMonitoringPendingAdapter({store,reader,assertOwned,baseCommit}={}){
 need(typeof store?.read==="function"&&typeof store.advance==="function"&&typeof reader?.snapshot==="function"&&typeof assertOwned==="function"&&typeof baseCommit==="string"&&/^[a-f0-9]{40}$/.test(baseCommit),"Invalid pending adapter controls");
 async function read(){
  await assertOwned();
  const value=await store.read();
  const base=await reader.snapshot(baseCommit);
  need(base.commitSha===baseCommit,"Pending base identity mismatch");
  const files=reconstructMonitoringPending(base,value.state.journal);
  await assertOwned();
  return {value,base,files,batches:files.map(f=>f.batch)};
 }
 async function append(amendment){
  const before=await read();
  need(validateMonitoringAppend(before.batches,amendment),"Pending append rejected");
  const record={path:before.files[amendment.batchIndex].path,observation:amendment.observation};
  await assertOwned();
  await store.advance({expectedBlobSha:before.value.blobSha,expectedRevision:before.value.state.journal.revision,event:{type:"append",baseCommit,record}});
  const after=await read();
  need(equal(after.batches,amendment.batches),"Pending append readback mismatch");
  return true;
 }
 async function proposal(){
  const {base,files,value}=await read();
  if(!value.state.journal.records.length)return null;
  const changedPaths=[...new Set(value.state.journal.records.map(r=>r.path))].sort();
  const proof=verifyMonitoringEvidenceProposal({base,candidate:{commitSha:baseCommit,files},changedPaths});
  return {baseCommit,files,observationIds:proof.observationIds};
 }
 return {read,append,proposal};
}
