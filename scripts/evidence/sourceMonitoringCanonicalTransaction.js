import {open,readdir,readFile,unlink} from "node:fs/promises";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {createMonitoringFileTransaction} from "./sourceMonitoringFileTransaction.js";

// Local checkout only. Every monitoring writer must use this directory lock.
// Editorial writers must not run concurrently. Git publication is separate.
export function createCanonicalMonitoringTransaction(root){
 const folder=join(root,"docs/research/evidence/2027/published-verification");
 return async work=>{
  const lockPath=join(folder,".monitoring.lock");
  const lock=await open(lockPath,"wx",0o600);
  try{
   const names=(await readdir(folder)).filter(n=>n.endsWith(".json")).sort();
   const batches=await Promise.all(names.map(async n=>JSON.parse(await readFile(join(folder,n),"utf8"))));
   let staged=null;
   const accepted=await work({
    readBatches:async()=>JSON.parse(JSON.stringify(batches)),
    stageAppend:async change=>{
     // Fail closed until access evidence has a canonical validated schema.
     if(staged||change.accessEvidence!==null||!Number.isInteger(change.batchIndex)||
        !names[change.batchIndex])return false;
     staged=change;
     return true;
    }
   });
   if(accepted!==true||!staged)return false;
   const {batchIndex,batch}=staged;
   return await createMonitoringFileTransaction(join(folder,names[batchIndex]))(current=>
    isDeepStrictEqual(current,batches[batchIndex])?batch:null);
  }finally{try{await lock.close();}finally{await unlink(lockPath);}}
 };
}
