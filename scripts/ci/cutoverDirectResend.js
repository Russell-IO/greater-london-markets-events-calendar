// Direct Resend adapter. Not wired into production until a durable journal
// and owner-approved sender/recipient have been configured and rehearsed.
import {createHmac} from "node:crypto";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const email=v=>typeof v==="string"&&v.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
const keyPattern=/^calendar-2027:[a-zA-Z0-9:-]{1,180}$/;
const providerId=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export const RESEND_RETRY_MS=23*60*60*1000;
export function createDirectResendTransport({token,sender,recipient,journal,fetchImpl=globalThis.fetch,clock=Date.now}){
 need(typeof token==="string"&&token.length>0&&!/[\r\n]/.test(token)&&email(sender)&&email(recipient),"Invalid direct email configuration");
 need(typeof journal?.reserve==="function"&&typeof journal?.accept==="function","Missing durable direct email journal");
 return async function send({key,subject,text}){
  need(typeof key==="string"&&keyPattern.test(key)&&typeof subject==="string"&&subject.length>0&&subject.length<=200&&!/[\r\n]/.test(subject)&&typeof text==="string"&&text.length>0&&text.length<=20000,"Invalid direct email payload");
  const body=JSON.stringify({from:sender,to:[recipient],subject,text});
  // Keyed fingerprint avoids publishing addresses or a guessable address hash.
  // Credential or payload changes deliberately require manual reconciliation.
  const fingerprint=createHmac("sha256",token).update(body).digest("hex");
  const now=clock();
  need(Number.isSafeInteger(now)&&now>=0,"Invalid email clock");
  const record=await journal.reserve({key,fingerprint,firstAttemptAt:now});
  need(record?.key===key&&record.fingerprint===fingerprint&&Number.isSafeInteger(record.firstAttemptAt)&&record.firstAttemptAt>=0&&record.firstAttemptAt<=now,"Conflicting or invalid email reservation");
  if(record.providerId!==undefined){
   need(providerId(record.providerId),"Invalid stored provider receipt");
   return {accepted:true,key};
  }
  // Keep margin below the provider's 24h lifetime, measured from the first
  // persisted reservation. Never reset the timestamp on a retry.
  const sendAt=clock();
  need(Number.isSafeInteger(sendAt)&&sendAt>=now&&sendAt-record.firstAttemptAt<RESEND_RETRY_MS,"Email retry window expired; reconcile with provider");
  let response;
  try{response=await fetchImpl("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":key},body});}
  catch{throw Error("Direct email acceptance uncertain");}
  need(response.ok,"Direct email HTTP "+response.status);
  let receipt;
  try{receipt=await response.json();}catch{throw Error("Invalid direct email receipt");}
  need(providerId(receipt?.id),"Invalid direct email receipt");
  const accepted=await journal.accept({key,fingerprint,firstAttemptAt:record.firstAttemptAt,providerId:receipt.id});
  need(accepted?.key===key&&accepted.fingerprint===fingerprint&&accepted.firstAttemptAt===record.firstAttemptAt&&accepted.providerId===receipt.id,"Email receipt not durably confirmed");
  return {accepted:true,key};
 };
}
