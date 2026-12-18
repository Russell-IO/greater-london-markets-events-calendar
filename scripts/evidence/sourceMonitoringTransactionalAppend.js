import {validateMonitoringAppend} from "./sourceMonitoringAppendGuard.js";

// Backend must serialize transactions, read the authoritative canonical
// batches inside the transaction, and atomically commit batches and access
// evidence. A true result must mean durable commit, not merely staging.
export function createTransactionalMonitoringAppend({transaction}){
 if(typeof transaction!=="function")throw Error("Missing durable transaction");
 return async amendment=>{
  if(!amendment||typeof amendment!=="object")return false;
  // Canonical evidence is JSON data. Rehydrate in the current realm so
  // strict equality also works with VM-backed callers (including Jest).
  const snapshot=JSON.parse(JSON.stringify(amendment));
  const result=await transaction(async tx=>{
   if(typeof tx?.readBatches!=="function"||typeof tx?.stageAppend!=="function")
    throw Error("Invalid monitoring transaction");
   const current=await tx.readBatches();
   if(!validateMonitoringAppend(current,snapshot))return false;
   return await tx.stageAppend({
    batchIndex:snapshot.batchIndex,
    batch:snapshot.batches[snapshot.batchIndex],
    observationId:snapshot.observation.id,
    accessEvidence:snapshot.accessEvidence??null
   })===true;
  });
  return result===true;
 };
}
