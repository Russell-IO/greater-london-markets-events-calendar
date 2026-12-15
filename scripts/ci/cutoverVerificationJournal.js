// Durable write-ahead verification records, on the dedicated state branch only.
// Never initialize branches or overwrite a reservation. A single serialized
// release runner is still required for all ledger and ticket mutations.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {STATE_BRANCH} from "./cutoverStore.js";
const api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const hex=(v,n)=>typeof v==="string"&&v.length===n&&/^[a-f0-9]+$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const keys=(v,k)=>v&&Object.keys(v).sort().join("|")===k.sort().join("|");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const encode=r=>Buffer.from(JSON.stringify(r)+"\n","utf8");
export function verificationRequest({kind,workflowSha,revision,attempt,preview=null}){
 need(["production","privacy","preview"].includes(kind)&&hex(workflowSha,40)&&Number.isSafeInteger(revision)&&revision>=0&&positive(attempt),"Invalid verification request");
 if(kind==="preview"){
  need(keys(preview,["url","sha","mode"])&&hex(preview.sha,40)&&["enabled","disabled"].includes(preview.mode)&&typeof preview.url==="string"&&/^https:\/\/[a-f0-9]{8}-greater-london-markets-events-calendar\.sachinkainth\.workers\.dev\/$/.test(preview.url),"Invalid verification preview identity");
  preview={url:preview.url,sha:preview.sha,mode:preview.mode};
 }else need(preview===null,"Unexpected preview identity");
 const request={kind,workflowSha,revision,attempt,preview};
 return {...request,requestId:createHash("sha256").update(JSON.stringify(request)).digest("hex")};
}
function validate(record,requestId){
 need(keys(record,["schemaVersion","request","notBefore","runId"])&&record.schemaVersion===1&&date(record.notBefore)&&(record.runId===null||positive(record.runId)),"Invalid persisted verification record");
 const request=record.request;
 need(keys(request,["kind","workflowSha","revision","attempt","preview","requestId"]),"Invalid persisted request shape");
 need(verificationRequest(request).requestId===requestId&&request.requestId===requestId,"Persisted verification identity mismatch");
 return record;
}
export function createVerificationJournal({token,fetchImpl=globalThis.fetch,delay=sleep,drillBranch=null}){
 need(typeof token==="string"&&token.length>0,"Missing verification journal credential");
 need(drillBranch===null||/^ops\/cutover-verification-drill-[1-9][0-9]*-[1-9][0-9]*$/.test(drillBranch),"Invalid isolated verification drill branch");
 const branch=drillBranch??STATE_BRANCH;
 let queue=Promise.resolve();
 function serialize(fn){const result=queue.then(fn);queue=result.catch(()=>{});return result;}
 function path(id){need(hex(id,64),"Invalid verification journal ID");return "cutover-state/verification/"+id+".json";}
 async function request(method,url,body){
  let r;
  try{r=await fetchImpl(url,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw Error("Verification journal transport failed");}
  if(method==="GET"&&r.status===404)return null;
  need(r.ok,"Verification journal HTTP "+r.status);
  return r.json();
 }
 async function read(id){
  const p=path(id),f=await request("GET",api+p+"?ref="+encodeURIComponent(branch));
  if(!f)return null;
  need(f.type==="file"&&f.path===p&&f.encoding==="base64"&&typeof f.content==="string"&&hex(f.sha,40),"Invalid journal response");
  const bytes=Buffer.from(f.content,"base64");
  need(bytes.length<=8192&&bytes.length===f.size&&blob(bytes)===f.sha,"Verification journal integrity mismatch");
  return {record:validate(JSON.parse(bytes.toString("utf8")),id),blobSha:f.sha};
 }
 async function write(id,record,prior){
  const bytes=encode(validate(record,id)),wanted=blob(bytes);
  let acknowledged=false;
  try{
   await request("PUT",api+path(id),{branch,message:"Record cutover verification "+id,content:bytes.toString("base64"),...(prior?{sha:prior.blobSha}:{})});
   acknowledged=true;
  }catch{/* Read back, never repeat the PUT. */}
  let after=await read(id);
  for(const ms of [250,500,1000,2000,4000]){
   if((after?.blobSha??null)!==(prior?.blobSha??null))break;
   await delay(ms);after=await read(id);
  }
  need(after?.blobSha===wanted,"Verification journal write uncertain");
  return {record:after.record,acknowledged};
 }
 function reserve(input,notBefore){
  return serialize(async()=>{
   const request=verificationRequest(input);
   need(date(notBefore),"Invalid verification reservation time");
   const prior=await read(request.requestId);
   if(prior)return {record:prior.record,created:false};
   const result=await write(request.requestId,{schemaVersion:1,request,notBefore,runId:null},null);
   // Even if the bytes were persisted, a lost/conflicting acknowledgement
   // cannot authorize a dispatch. Recover or escalate instead.
   return {record:result.record,created:result.acknowledged};
  });
 }
 function recordRun(id,runId){
  return serialize(async()=>{
   need(positive(runId),"Invalid verification run ID");
   const prior=await read(id);
   need(prior,"Missing verification reservation");
   if(prior.record.runId!==null){need(prior.record.runId===runId,"Conflicting verification run ID");return prior.record;}
   return (await write(id,{...prior.record,runId},prior)).record;
  });
 }
 return {read,reserve,recordRun};
}
