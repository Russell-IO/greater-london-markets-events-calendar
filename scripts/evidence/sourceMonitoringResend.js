// Isolated source-monitoring Resend transport. Never use cutover credentials
// or state. The caller must explicitly enable it and supply a durable journal.
import {createHash,createHmac} from "node:crypto";
import {Buffer} from "node:buffer";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const email=v=>typeof v==="string"&&v.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
const keyOk=v=>typeof v==="string"&&/^source-monitoring:[a-f0-9]{64}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const validTime=v=>Number.isSafeInteger(v)&&v>=0;
const windowMs=23*3600000;
async function readReceipt(response){
 const reader=response.body?.getReader();
 need(reader,"Missing provider response body");
 let size=0;const chunks=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   need(size<=4096,"Provider receipt exceeds limit");
   chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
// Pure request identity, shared by delivery and receipt reconciliation.
export function monitoringResendRequest({token,sender,recipient,key,subject,text,payloadDigest}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/[\r\n]/.test(token)&&email(sender)&&email(recipient),"Invalid monitoring email configuration");
  need(keyOk(key)&&typeof subject==="string"&&subject.length>0&&subject.length<=200&&!/[\r\n]/.test(subject)&&typeof text==="string"&&text.length>0&&text.length<=20000,"Invalid monitoring email payload");
  need(payloadDigest===createHash("sha256").update(JSON.stringify({key,subject,text})).digest("hex"),"Monitoring email payload digest mismatch");
  const body=JSON.stringify({from:sender,to:[recipient],subject,text});
  const fingerprint=createHmac("sha256",token).update(body).digest("hex");
 return {body,fingerprint};
}
export function createMonitoringResendTransport({enabled=false,token,sender,recipient,journal,fetchImpl=globalThis.fetch,clock=Date.now}={}){
 need(enabled===true,"Monitoring email transport disabled");
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/[\r\n]/.test(token)&&email(sender)&&email(recipient),"Invalid monitoring email configuration");
 need(typeof journal?.reserve==="function"&&typeof journal.accept==="function"&&typeof fetchImpl==="function"&&typeof clock==="function","Missing monitoring email controls");
 return async function send({key,subject,text,payloadDigest}){
  const {body,fingerprint}=monitoringResendRequest({token,sender,recipient,key,subject,text,payloadDigest});
  const now=clock();need(validTime(now),"Invalid email clock");
  const record=await journal.reserve({key,fingerprint,firstAttemptAt:now});
  need(record?.key===key&&record.fingerprint===fingerprint&&validTime(record.firstAttemptAt)&&record.firstAttemptAt<=now,"Conflicting monitoring email reservation");
  const accepted=()=>({key,payloadDigest,status:"accepted"});
  if(record.providerId!==undefined){need(uuid(record.providerId),"Invalid stored monitoring email receipt");return accepted();}
  const sendAt=clock();
  need(validTime(sendAt)&&sendAt>=now&&sendAt-record.firstAttemptAt<windowMs,"Monitoring email retry window expired");
  let response;
  try{
   response=await fetchImpl("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":key},body});
   // Conservative: no HTTP error is automatically certified nonacceptance.
   // Conflict/timeout/rate-limit must be reconciled, not blindly retried.
   need(response.ok&&response.status>=200&&response.status<300,"Unconfirmed provider acceptance");
   const receipt=await readReceipt(response);
   need(uuid(receipt?.id),"Invalid provider receipt");
   const saved=await journal.accept({key,fingerprint,firstAttemptAt:record.firstAttemptAt,providerId:receipt.id});
   need(saved?.key===key&&saved.fingerprint===fingerprint&&saved.firstAttemptAt===record.firstAttemptAt&&saved.providerId===receipt.id,"Provider receipt not durably confirmed");
   return accepted();
  }catch{throw Error("Monitoring email acceptance uncertain");}
  finally{if(response?.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 };
}
