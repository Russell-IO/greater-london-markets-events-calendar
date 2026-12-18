import {newMonitoringPendingState,validateMonitoringPendingState,advanceMonitoringPendingState} from "./sourceMonitoringPendingState.js";
// Isolated GitHub-backed CAS for operational monitoring journals. Does not
// create branches, initialize remote state or publish evidence.
import {Buffer} from "node:buffer";
import {createHash,randomUUID} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {newMonitoringRunJournal,replayMonitoringRunJournal,appendMonitoringRunCheckpoint} from "./sourceMonitoringRunJournal.js";
import {newMonitoringReviewState,replayMonitoringReviewState,advanceMonitoringReviewState} from "./sourceMonitoringReviewState.js";

import {monitoringRequestState,validateMonitoringRequestState,appendMonitoringReservation} from "./sourceMonitoringLedger.js";
import {newMonitoringProviderState,validateMonitoringProviderState,transitionMonitoringProviderState} from "./sourceMonitoringProviderJournal.js";

import {newMonitoringLeaseState,replayMonitoringLeaseState,advanceMonitoringLeaseState} from "./sourceMonitoringLeaseState.js";

import {newMonitoringPublicationJournal,replayMonitoringPublicationJournal,advanceMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";

export const MONITORING_STATE_BRANCH="ops/calendar-source-monitoring-state";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
// Wrap existing accounting state with a revision derived from its
// irreversible transitions, not a second history or arbitrary counter.
function accountingJournal(state,revision){return {revision,state};}
function validateAccounting(journal,validateState,revisionFor){
 need(journal&&Object.keys(journal).sort().join(",")==="revision,state","Invalid accounting journal");
 const rows=validateState(journal.state);
 need(Number.isSafeInteger(journal.revision)&&journal.revision===revisionFor(rows),"Invalid accounting revision");
 return rows;
}
const requestRevision=rows=>rows.length;
const providerRevision=rows=>rows.length+rows.filter(row=>row.providerId!==undefined).length;
const kinds=Object.freeze({
 pending:{path:"source-monitoring-state/pending.json",initial:newMonitoringPendingState,validate:validateMonitoringPendingState,advance:advanceMonitoringPendingState},
 publication:{path:"source-monitoring-state/publication.json",initial:newMonitoringPublicationJournal,validate:replayMonitoringPublicationJournal,advance:advanceMonitoringPublicationJournal},
 lease:{path:"source-monitoring-state/lease.json",initial:newMonitoringLeaseState,validate:replayMonitoringLeaseState,advance:advanceMonitoringLeaseState},
 requests:{
  path:"source-monitoring-state/requests.json",
  initial:()=>accountingJournal(monitoringRequestState(),0),
  validate:j=>validateAccounting(j,validateMonitoringRequestState,requestRevision),
  advance:(j,event)=>accountingJournal(appendMonitoringReservation(j.state,event),j.revision+1)
 },
 provider:{
  path:"source-monitoring-state/provider.json",
  initial:()=>accountingJournal(newMonitoringProviderState(),0),
  validate:j=>validateAccounting(j,validateMonitoringProviderState,providerRevision),
  advance:(j,event)=>{
   need(event&&Object.keys(event).sort().join(",")==="input,type","Invalid provider transition");
   const result=transitionMonitoringProviderState(j.state,event.type,event.input);
   need(result.changed,"Provider transition is already recorded");
   return accountingJournal(result.state,j.revision+1);
  }
 },
 runs:{path:"source-monitoring-state/runs.json",initial:newMonitoringRunJournal,validate:replayMonitoringRunJournal,advance:appendMonitoringRunCheckpoint},
 reviews:{path:"source-monitoring-state/reviews.json",initial:newMonitoringReviewState,validate:replayMonitoringReviewState,advance:advanceMonitoringReviewState}
});
const maxBytes=512*1024,maxResponse=1024*1024;
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const blob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
function kindInfo(kind){
 need(typeof kind==="string"&&Object.hasOwn(kinds,kind),"Unknown monitoring state kind");
 return kinds[kind];
}
function validate(kind,state){
 const info=kindInfo(kind);
 need(state&&Object.keys(state).sort().join(",")==="journal,kind,mutationId,schemaVersion"&&state.schemaVersion===1&&state.kind===kind,"Invalid shared monitoring state");
 info.validate(state.journal);
 need(state.journal.revision===0?state.mutationId===null:uuid(state.mutationId),"Invalid shared monitoring mutation identity");
 return state;
}
// Pure initializer for a future separately authorized create-only drill.
export function newSharedMonitoringState(kind){
 return {schemaVersion:1,kind,mutationId:null,journal:kindInfo(kind).initial()};
}
// The initialization plan derives every path and payload from the same
// registry and encoder used by operational reads and writes.
export function initialSharedMonitoringFiles(){
 return Object.keys(kinds).sort().map(kind=>({path:kindInfo(kind).path,content:encode(kind,newSharedMonitoringState(kind)).toString("utf8")}));
}
function encode(kind,state){
 validate(kind,state);
 const bytes=Buffer.from(JSON.stringify(state)+"\n","utf8");
 need(bytes.length<=maxBytes,"Shared monitoring state capacity exceeded");
 return bytes;
}
async function readJson(response){
 const reader=response.body?.getReader();
 need(reader,"Missing monitoring storage response");
 let size=0;const chunks=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   need(size<=maxResponse,"Monitoring storage response exceeds limit");
   chunks.push(Buffer.from(value));
  }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createSharedMonitoringStore({kind,token,drillBranch=null,fetchImpl=globalThis.fetch,delay=sleep}={}){
 const info=kindInfo(kind);
 need(typeof token==="string"&&token.length>0&&token.length<=2048&&!/\s/.test(token)&&typeof fetchImpl==="function"&&typeof delay==="function","Invalid monitoring storage configuration");
 need(drillBranch===null||typeof drillBranch==="string"&&/^ops\/source-monitoring-storage-drill-[1-9][0-9]*-[1-9][0-9]*$/.test(drillBranch),"Invalid isolated monitoring branch");
 const branch=drillBranch??MONITORING_STATE_BRANCH;
 const endpoint=root+info.path;
 async function request(method,url,body){
  let response;
  try{response=await fetchImpl(url,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{
   Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28",
   ...(body?{"Content-Type":"application/json"}:{})
  },...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw Error("Monitoring storage "+method+" transport unconfirmed");}
  try{
   need(response.ok,"Monitoring storage "+method+" HTTP "+response.status);
   if(method==="GET")return await readJson(response);
  }finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 }
 async function read(){
  const file=await request("GET",endpoint+"?ref="+encodeURIComponent(branch));
  need(file?.type==="file"&&file.path===info.path&&file.encoding==="base64"&&typeof file.content==="string"&&sha(file.sha)&&Number.isSafeInteger(file.size)&&file.size>=0&&file.size<=maxBytes,"Invalid monitoring state file response");
  const bytes=Buffer.from(file.content,"base64");
  need(bytes.length===file.size&&blob(bytes)===file.sha,"Monitoring state content integrity mismatch");
  const state=validate(kind,JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
  return {state,blobSha:file.sha};
 }
 async function advance({expectedBlobSha,expectedRevision,event}){
  need(sha(expectedBlobSha)&&Number.isSafeInteger(expectedRevision)&&expectedRevision>=0,"Missing expected monitoring state identity");
  const before=await read();
  need(before.blobSha===expectedBlobSha&&before.state.journal.revision===expectedRevision,"Stale monitoring state identity");
  // Derive the exact next state ourselves, never accept caller replacements.
  // A distinct persisted mutation ID prevents two competing identical events
  // from both mistaking a single successful write for their own success.
  const next={...before.state,mutationId:randomUUID(),journal:info.advance(before.state.journal,event)};
  need(next.journal.revision===expectedRevision+1,"Invalid monitoring revision");
  const bytes=encode(kind,next),wanted=blob(bytes);
  let failed=false;
  try{await request("PUT",endpoint,{branch,sha:before.blobSha,message:"Record source monitoring "+kind+" revision "+next.journal.revision+(kind==="pending"&&event.type==="rebase"?"\n\nReviewed rebase "+event.fromBaseCommit+" -> "+event.toBaseCommit+"; evidence "+event.evidenceDigest:""),content:bytes.toString("base64")});}
  catch{failed=true;}
  let after=await read();
  for(const ms of [250,500,1000,2000]){
   if(after.blobSha!==before.blobSha)break;
   await delay(ms);after=await read();
  }
  need(after.blobSha===wanted&&after.state.mutationId===next.mutationId,"Monitoring state write unconfirmed or conflicting");
  return {...after,reconciled:failed};
 }
 return {read,advance};
}

// The caller must hold a confirmed whole-operation distributed lease. CAS
// alone cannot guarantee an exclusive interval spanning external HTTP I/O.
// A failed or ambiguous reservation must never authorize an HTTP request.
export function createSharedRequestAccounting(options){
 const store=createSharedMonitoringStore({...options,kind:"requests"});
 return {
  async read(){const before=await store.read();return {rows:before.state.journal.state.rows,blobSha:before.blobSha,revision:before.state.journal.revision};},
  async reserve({expectedBlobSha,expectedRevision,reservation}){
   const result=await store.advance({expectedBlobSha,expectedRevision,event:reservation});
   return {rows:result.state.journal.state.rows,blobSha:result.blobSha,revision:result.state.journal.revision};
  }
 };
}
export function createSharedProviderJournal(options){
 const store=createSharedMonitoringStore({...options,kind:"provider"});
 async function transition(type,input){
  const before=await store.read(),journal=before.state.journal;
  const result=transitionMonitoringProviderState(journal.state,type,input);
  // Replaying a confirmed reservation/receipt is read-only. The caller must
  // independently hold exclusive ownership of notification execution.
  if(!result.changed)return result.record;
  const after=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:journal.revision,event:{type,input}});
  return after.state.journal.state.records.find(r=>r.key===input.key);
 }
 return {reserve:input=>transition("reserve",input),accept:input=>transition("accept",input)};
}

// One shared lock spans the entire monitoring operation (including
// notifications). Only the exact confirmed acquisition authorizes work.
// A failed callback, interrupted runner or uncertain release is not a
// takeover signal. Reconciliation belongs to a separate reviewed procedure.
export function createSharedMonitoringLease({holder,clock=Date.now,...options}){
 need(typeof holder==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,199}$/.test(holder)&&typeof clock==="function","Invalid monitoring lease holder");
 const store=createSharedMonitoringStore({...options,kind:"lease"});
 let busy=false;
 async function withLease(work){
  need(typeof work==="function"&&!busy,"Monitoring lease unavailable");
  busy=true;
  try{
   const before=await store.read();
   need(replayMonitoringLeaseState(before.state.journal)===null,"Monitoring lease already held");
   const leaseId=randomUUID(),identity={holder,leaseId};
   const acquired=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:before.state.journal.revision,event:{...identity,type:"acquire",at:clock()}});
   let active=true;
   async function assertOwned(){
    need(active,"Monitoring lease no longer active");
    const current=await store.read();
    const owner=replayMonitoringLeaseState(current.state.journal);
    need(owner?.holder===holder&&owner.leaseId===leaseId&&current.blobSha===acquired.blobSha,"Monitoring lease ownership unconfirmed");
    return current;
   }
   try{
    await assertOwned();
    const result=await work({leaseId,assertOwned});
    const current=await assertOwned();
    await store.advance({expectedBlobSha:current.blobSha,expectedRevision:current.state.journal.revision,event:{...identity,type:"release",at:clock()}});
    return result;
   }finally{active=false;}
  }finally{busy=false;}
 }
 return {withLease,read:store.read};
}
