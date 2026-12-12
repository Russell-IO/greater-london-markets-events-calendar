// Write-once provider reservations and receipts on existing cutover state.
// No address, message body, provider credential or branch initialization.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {STATE_BRANCH} from "./cutoverStore.js";
const api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const keyOk=k=>typeof k==="string"&&/^calendar-2027:[1-9][0-9]*:(succeeded|premerge-failed|rolled-back|rollback-failed|blocked)$/.test(k);
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const hash=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function canonical(r,kind,key){
 const fields=kind==="receipt"?"fingerprint,firstAttemptAt,key,providerId":"fingerprint,firstAttemptAt,key";
 need(r&&Object.keys(r).sort().join(",")===fields&&typeof key==="string"&&r.key===key&&hex(r.fingerprint)&&Number.isSafeInteger(r.firstAttemptAt)&&r.firstAttemptAt>=0&&(kind!=="receipt"||uuid(r.providerId)),"Invalid email journal record");
 return {key:r.key,fingerprint:r.fingerprint,firstAttemptAt:r.firstAttemptAt,...(kind==="receipt"?{providerId:r.providerId}:{})};
}
const same=(a,b)=>a.key===b.key&&a.fingerprint===b.fingerprint&&a.firstAttemptAt===b.firstAttemptAt;
export function createEmailDeliveryJournal({token,fetchImpl=globalThis.fetch,delay=sleep,drillBranch=null}){
 need(typeof token==="string"&&token.length>0,"Missing email journal credential");
 need(drillBranch===null||(typeof drillBranch==="string"&&/^ops\/cutover-email-drill-[1-9][0-9]*$/.test(drillBranch)),"Invalid isolated email drill branch");
 const branch=drillBranch??STATE_BRANCH;
 const validateKey=key=>need(typeof key==="string"&&(drillBranch===null?keyOk(key):key==="calendar-2027:delivery-drill:"+drillBranch.slice("ops/cutover-email-drill-".length)),"Email key outside journal scope");
 let queue=Promise.resolve();
 const serialize=fn=>{const p=queue.then(fn);queue=p.catch(()=>{});return p;};
 const path=(key,kind)=>"cutover-state/email-delivery/"+hash(key)+"-"+kind+".json";
 async function request(method,url,body){
  let r;
  try{r=await fetchImpl(url,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw Error("Email journal transport uncertain");}
  if(method==="GET"&&r.status===404)return null;
  need(r.ok,"Email journal HTTP "+r.status);return r.json();
 }
 async function read(key,kind){
  const p=path(key,kind),f=await request("GET",api+p+"?ref="+encodeURIComponent(branch));
  if(!f)return null;
  need(f.type==="file"&&f.path===p&&f.encoding==="base64"&&typeof f.content==="string","Invalid email journal file");
  const b=Buffer.from(f.content,"base64");
  need(b.length<=4096&&b.length===f.size&&blob(b)===f.sha,"Email journal integrity mismatch");
  return canonical(JSON.parse(b.toString("utf8")),kind,key);
 }
 async function create(r,kind){
  const p=path(r.key,kind),b=Buffer.from(JSON.stringify(r)+"\n");
  try{await request("PUT",api+p,{branch,message:"Reserve email "+kind+" "+hash(r.key),content:b.toString("base64")});}catch{/* Reconcile exact immutable readback, never repeat write. */}
  let after=await read(r.key,kind);
  for(const ms of [250,500,1000,2000,4000]){if(after)break;await delay(ms);after=await read(r.key,kind);}
  need(after&&same(after,r)&&(kind!=="receipt"||after.providerId===r.providerId),"Email journal write uncertain or conflicting");
  return after;
 }
 function reserve(input){return serialize(async()=>{
  validateKey(input?.key);
  const r=canonical(input,"reservation",input?.key);
  let prior=await read(r.key,"reservation");
  const receipt=await read(r.key,"receipt");
  need(!receipt||prior,"Receipt without reservation");
  if(!prior)prior=await create(r,"reservation");
  need(prior.fingerprint===r.fingerprint&&prior.firstAttemptAt<=r.firstAttemptAt,"Conflicting email reservation");
  if(receipt){need(same(prior,receipt),"Conflicting email receipt");return receipt;}
  return prior;
 });}
 function accept(input){return serialize(async()=>{
  validateKey(input?.key);
  const r=canonical(input,"receipt",input?.key),prior=await read(r.key,"reservation");
  need(prior&&same(prior,r),"Missing or conflicting email reservation");
  const receipt=await read(r.key,"receipt");
  if(receipt){need(same(receipt,r)&&receipt.providerId===r.providerId,"Conflicting email receipt");return receipt;}
  return create(r,"receipt");
 });}
 return {reserve,accept};
}
