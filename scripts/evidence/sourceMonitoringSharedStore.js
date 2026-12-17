// Isolated GitHub-backed CAS for operational monitoring journals. Does not
// create branches, initialize remote state, acquire leases or publish evidence.
import {Buffer} from "node:buffer";
import {createHash,randomUUID} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {newMonitoringRunJournal,replayMonitoringRunJournal,appendMonitoringRunCheckpoint} from "./sourceMonitoringRunJournal.js";
import {newMonitoringReviewState,replayMonitoringReviewState,advanceMonitoringReviewState} from "./sourceMonitoringReviewState.js";

export const MONITORING_STATE_BRANCH="ops/calendar-source-monitoring-state";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
const kinds=Object.freeze({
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
  try{await request("PUT",endpoint,{branch,sha:before.blobSha,message:"Record source monitoring "+kind+" revision "+next.journal.revision,content:bytes.toString("base64")});}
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
