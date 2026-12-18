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
export function validateMonitoringProviderState(state){
 need(state&&Object.keys(state).sort().join(",")==="checksum,records,schemaVersion"&&state.schemaVersion===1&&Array.isArray(state.records)&&state.records.length<=10000&&state.checksum===hash(state.records)&&
 state.records.every(r=>r&&valid(r,r.providerId!==undefined))&&new Set(state.records.map(r=>r.key)).size===state.records.length,"Invalid monitoring provider journal");
 return state.records;
}
export function newMonitoringProviderState(){return snapshot([]);}
// Return the exact prior record on a replay; no state replacement in that case.
export function transitionMonitoringProviderState(state,kind,input){
 need(kind==="reserve"||kind==="accept","Invalid provider transition");
 need(valid(input,kind==="accept"),kind==="reserve"?"Invalid provider reservation":"Invalid provider receipt");
 const records=validateMonitoringProviderState(state),prior=records.find(r=>r.key===input.key);
 if(kind==="reserve"){
  if(prior){
   need(prior.fingerprint===input.fingerprint&&prior.firstAttemptAt<=input.firstAttemptAt,"Conflicting provider reservation");
   return {state,record:prior,changed:false};
  }
  need(records.length<10000,"Provider journal capacity exceeded");
  const record={...input};
  return {state:snapshot([...records,record]),record,changed:true};
 }
 need(prior&&same(prior,input),"Missing or conflicting provider reservation");
 if(prior.providerId!==undefined){
  need(prior.providerId===input.providerId,"Conflicting provider receipt");
  return {state,record:prior,changed:false};
 }
 const record={...input};
 return {state:snapshot(records.map(r=>r.key===input.key?record:r)),record,changed:true};
}
export async function initializeMonitoringProviderJournal(path){
 const file=await open(path,"wx",0o600);
 try{await file.writeFile(JSON.stringify(newMonitoringProviderState())+"\n");await file.sync();}finally{await file.close();}
 const directory=await open(dirname(path),"r");
 try{await directory.sync();}finally{await directory.close();}
}
export function createMonitoringProviderJournal(path){
 const transact=createMonitoringFileTransaction(path);
 async function transition(kind,input){
  let result;
  await transact(state=>{
   result=transitionMonitoringProviderState(state,kind,input);
   return result.changed?result.state:null;
  });
  return result.record;
 }
 return {reserve:input=>transition("reserve",input),accept:input=>transition("accept",input)};
}
