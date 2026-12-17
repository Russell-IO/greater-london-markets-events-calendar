// Separate provider receipts; local persistent filesystem only.
import {createHash} from "node:crypto";
import {open} from "node:fs/promises";
import {dirname} from "node:path";
import {createMonitoringFileTransaction} from "./sourceMonitoringFileTransaction.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const valid=(r,receipt)=>r&&Object.keys(r).sort().join(",")===(receipt?"fingerprint,firstAttemptAt,key,providerId":"fingerprint,firstAttemptAt,key")&&
 typeof r.key==="string"&&/^source-monitoring:[a-f0-9]{64}$/.test(r.key)&&typeof r.fingerprint==="string"&&/^[a-f0-9]{64}$/.test(r.fingerprint)&&
 Number.isSafeInteger(r.firstAttemptAt)&&r.firstAttemptAt>=0&&(!receipt||typeof r.providerId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.providerId));
const same=(a,b)=>a.key===b.key&&a.fingerprint===b.fingerprint&&a.firstAttemptAt===b.firstAttemptAt;
const snapshot=records=>({schemaVersion:1,records,checksum:hash(records)});
function checked(state){
 need(state?.schemaVersion===1&&Array.isArray(state.records)&&state.records.length<=10000&&state.checksum===hash(state.records)&&
 state.records.every(r=>valid(r,r.providerId!==undefined))&&new Set(state.records.map(r=>r.key)).size===state.records.length,"Invalid monitoring provider journal");
 return state.records;
}
export async function initializeMonitoringProviderJournal(path){
 const file=await open(path,"wx",0o600);
 try{await file.writeFile(JSON.stringify(snapshot([]))+"\n");await file.sync();}finally{await file.close();}
 const directory=await open(dirname(path),"r");
 try{await directory.sync();}finally{await directory.close();}
}
export function createMonitoringProviderJournal(path){
 const transact=createMonitoringFileTransaction(path);
 async function reserve(input){
  need(valid(input,false),"Invalid provider reservation");
  let result;
  await transact(state=>{
   const records=checked(state),prior=records.find(r=>r.key===input.key);
   if(prior){need(prior.fingerprint===input.fingerprint&&prior.firstAttemptAt<=input.firstAttemptAt,"Conflicting provider reservation");result=prior;return null;}
   need(records.length<10000,"Provider journal capacity exceeded");
   result={...input};return snapshot([...records,result]);
  });
  return result;
 }
 async function accept(input){
  need(valid(input,true),"Invalid provider receipt");
  let result;
  await transact(state=>{
   const records=checked(state),prior=records.find(r=>r.key===input.key);
   need(prior&&same(prior,input),"Missing or conflicting provider reservation");
   if(prior.providerId!==undefined){need(prior.providerId===input.providerId,"Conflicting provider receipt");result=prior;return null;}
   result={...input};return snapshot(records.map(r=>r.key===input.key?result:r));
  });
  return result;
 }
 return {reserve,accept};
}
