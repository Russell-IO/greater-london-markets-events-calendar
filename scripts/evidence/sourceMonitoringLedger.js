// Local durable request accounting for one trusted persistent filesystem.
// A scheduler on ephemeral runners needs a shared durable backend instead.
// Never auto-initialize missing state or automatically break a stale lock.
import {mkdir,open,rename,rmdir,unlink} from "node:fs/promises";
import {join,dirname,resolve} from "node:path";
import {randomUUID,createHash} from "node:crypto";

const limit=8*1024*1024;
const checksum=rows=>createHash("sha256").update(JSON.stringify(rows)).digest("hex");
const validRow=row=>row&&Object.keys(row).sort().join(",")==="at,hostname,kind,reservationId,runId,sourceId"&&
 typeof row.runId==="string"&&row.runId.length>0&&row.runId.length<=200&&
 typeof row.reservationId==="string"&&row.reservationId.startsWith(row.runId+":")&&
 Number.isSafeInteger(row.at)&&row.at>=0&&row.at<=8640000000000000&&
 typeof row.hostname==="string"&&row.hostname.length<=253&&/^[a-z0-9.-]+$/.test(row.hostname)&&
 typeof row.sourceId==="string"&&row.sourceId.startsWith("source:https://")&&row.sourceId.length<=2055&&
 ["source","redirect","robots"].includes(row.kind);

export function checkedRows(rows){
 if(!Array.isArray(rows)||!rows.every(validRow)||new Set(rows.map(row=>row.reservationId)).size!==rows.length)
  throw Error("Invalid request ledger");
 const counts=new Map();
 let last=-1;
 for(const row of rows){
  const count=counts.get(row.runId)??0;
  if(row.reservationId!==row.runId+":"+count||row.at<last)throw Error("Invalid request ledger sequence");
  counts.set(row.runId,count+1);
  last=row.at;
 }
 return rows;
}

// Pure state transitions used by both local and future shared storage.
export function monitoringRequestState(rows=[]){
 checkedRows(rows);
 return {schemaVersion:1,rows,checksum:checksum(rows)};
}
export function validateMonitoringRequestState(state){
 if(!state||Object.keys(state).sort().join(",")!=="checksum,rows,schemaVersion"||state.schemaVersion!==1)
  throw Error("Invalid request ledger");
 const rows=checkedRows(state.rows);
 if(state.checksum!==checksum(rows))throw Error("Request ledger checksum mismatch");
 return rows;
}
export function appendMonitoringReservation(state,reservation){
 const rows=validateMonitoringRequestState(state);
 return monitoringRequestState([...rows,{...reservation}]);
}

async function syncDirectory(path){
 const handle=await open(path,"r");
 try{await handle.sync();}finally{await handle.close();}
}

async function writeLedger(directory,rows){
 const body=JSON.stringify(monitoringRequestState(rows))+"\n";
 if(BufferByteLength(body)>limit)throw Error("Request ledger capacity exceeded");
 const temporary=join(directory,".ledger-"+randomUUID()+".tmp");
 const destination=join(directory,"ledger.json");
 let handle;
 try{
  handle=await open(temporary,"wx",0o600);
  await handle.writeFile(body,"utf8");
  await handle.sync();
  await handle.close();handle=null;
  await rename(temporary,destination);
  await syncDirectory(directory);
 }catch(error){
  if(handle)await handle.close().catch(()=>{});
  await unlink(temporary).catch(()=>{});
  throw error;
 }
}

// Avoid implicit global Buffer in the backend module.
function BufferByteLength(value){return new TextEncoder().encode(value).byteLength;}

async function readLedger(directory){
 const handle=await open(join(directory,"ledger.json"),"r");
 try{
  const stat=await handle.stat();
  if(!stat.isFile()||stat.size>limit)throw Error("Invalid request ledger file");
  const content=await handle.readFile("utf8");
  const state=JSON.parse(content);
  return validateMonitoringRequestState(state);
 }finally{await handle.close();}
}

// Explicit one-time initialization only, in a new operator-controlled
// directory. An existing directory (including incomplete initialization)
// must be inspected rather than reset.
export async function initializeMonitoringLedger(directory){
 const root=resolve(directory);
 await mkdir(root,{mode:0o700});
 await writeLedger(root,[]);
 await syncDirectory(dirname(root));
}

export function createMonitoringLedger(directory){
 const root=resolve(directory);
 const lock=join(root,"exclusive.lock");
 let active=null;

 async function withExclusiveLease(callback){
  if(typeof callback!=="function"||active)throw Error("Request ledger lease unavailable");
  // mkdir is an exclusive operation across processes on the same supported
  // filesystem. Do not wait, steal, or remove another process's lock.
  await mkdir(lock,{mode:0o700});
  let retain=false;
  try{
   await syncDirectory(root);
   const rows=await readLedger(root);
   const token={rows,writing:false,failed:false,closed:false};
   active=token;
   try{
    // Snapshot must not be mutated when persistReservation appends.
    return await callback(rows.map(row=>Object.freeze({...row})));
   }finally{
    token.closed=true;
    retain=token.failed||token.writing;
    active=null;
   }
  }finally{
   if(!retain){
    await rmdir(lock);
    await syncDirectory(root);
   }
  }
 }

 async function persistReservation(reservation){
  const token=active;
  if(!token||token.closed||token.failed||token.writing)return false;
  token.writing=true;
  try{
   const next=appendMonitoringReservation(monitoringRequestState(token.rows),reservation).rows;
   await writeLedger(root,next);
   token.rows=next;
   return true;
  }catch(error){
   // A failed or ambiguous fsync/rename requires operator reconciliation.
   // Leave the lock in place; do not risk sending after an uncharged write.
   token.failed=true;
   throw error;
  }finally{token.writing=false;}
 }
 // Advisory snapshot for DNS preflight. The actual transport must acquire
 // a fresh exclusive lease and recheck policy before charging an attempt.
 async function readSnapshot(){
  return withExclusiveLease(async rows=>rows);
 }
 return {withExclusiveLease,persistReservation,readLedger:readSnapshot};
}
