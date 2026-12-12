// Immutable notification payload, written before any email attempt.
// A retry uses the original bytes even if evidence or formatting later changes.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {STATE_BRANCH} from "./cutoverStore.js";
const api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=(alg,bytes)=>createHash(alg).update(bytes).digest("hex");
const blob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
function validate(email,key){
 need(email&&Object.keys(email).sort().join(",")==="key,subject,text"&&email.key===key&&typeof email.subject==="string"&&email.subject.length>0&&email.subject.length<=200&&!/[\r\n]/.test(email.subject)&&typeof email.text==="string"&&email.text.length>0&&email.text.length<=20000,"Invalid notification payload");
 return {key,subject:email.subject,text:email.text};
}
export function createNotificationOutbox({token,fetchImpl=globalThis.fetch,delay=sleep}){
 need(typeof token==="string"&&token.length>0,"Missing outbox credential");
 async function request(method,path,body){
  const r=await fetchImpl(api+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(method==="GET"&&r.status===404)return null;
  need(r.ok,"Notification outbox HTTP "+r.status);
  return r.json();
 }
 return async function prepare(key,build){
  need(typeof key==="string"&&/^calendar-2027:[1-9][0-9]*:(succeeded|premerge-failed|rolled-back|rollback-failed|blocked)$/.test(key)&&typeof build==="function","Invalid terminal outbox identity");
  const path="cutover-state/notifications/"+sha("sha256",key)+".json";
  const read=async()=>{
   const f=await request("GET",path+"?ref="+encodeURIComponent(STATE_BRANCH));
   if(!f)return null;
   need(f.type==="file"&&f.path===path&&f.encoding==="base64"&&typeof f.content==="string","Invalid outbox response");
   const bytes=Buffer.from(f.content,"base64");
   need(bytes.length<=65536&&bytes.length===f.size&&blob(bytes)===f.sha,"Outbox integrity mismatch");
   return {email:validate(JSON.parse(bytes.toString("utf8")),key),blobSha:f.sha};
  };
  const prior=await read();
  if(prior)return prior.email;
  const email=validate(await build(),key),bytes=Buffer.from(JSON.stringify(email)+"\n");
  need(bytes.length<=65536,"Outbox payload too large");
  try{await request("PUT",path,{branch:STATE_BRANCH,message:"Reserve terminal cutover email "+key,content:bytes.toString("base64")});}catch{/* Reconcile readback, never repeat PUT. */}
  let after=await read();
  for(const ms of [250,500,1000,2000,4000]){if(after)break;await delay(ms);after=await read();}
  need(after?.blobSha===blob(bytes),"Outbox write uncertain or conflicting");
  return after.email;
 };
}
